import * as THREE from "three";

/**
 * District 1 — World Trade Center Complex & Brookfield Place Waterfront
 * Pure-Code 1:1 Real-World Architectural Landmarks (6 Iconic Ensembles, 9 Verified DoITT BINs)
 *
 * Strictly fitted inside verified DoITT footprints & OBBs (data_raw/new_landmarks_verified.json),
 * grounded at exact +0.44m Manhattan sidewalk elevation with -2.4m dark-granite foundation aprons,
 * museum-grade real glass imperfections / weathered granite / verdigris copper patina shaders,
 * street-level grand portals, and lean <= 4 DC per landmark group (<= 28 DC total).
 *
 * Landmarks built:
 *   1. wtc3                       — 3 World Trade Center (175 Greenwich St, 328.9m, BIN 1088797)
 *   2. wtc4                       — 4 World Trade Center (150 Greenwich St, 297.8m, BIN 1088795)
 *   3. wtc7                       — 7 World Trade Center (250 Greenwich St, 226.5m, BIN 1086510)
 *   4. brookfield_200vesey        — 200 Vesey St / 3 WFC (225.2m, BIN 1000059)
 *   5. brookfield_225liberty      — 225 Liberty St / 2 WFC (196.6m, BIN 1000058)
 *                                   + Winter Garden Atrium (36.6m, BIN 1087217)
 *                                   + Liberty St Pedestrian Skybridge (11.3m, BIN 1795028)
 *   6. brookfield_250vesey_200lib — 250 Vesey St / 4 WFC (152.4m, BIN 1000060)
 *                                   + 200 Liberty St / 1 WFC (175.9m, BIN 1000057)
 */
export function buildFidiWtcWaterfront(ctx) {
  const {
    nightEmissives,
    mats,
    sharedPortalStoneMat,
    sharedWarmLobbyMat,
    sharedPortalGlassMat,
    placeAt,
    addBox,
    addTintedBox,
    addCyl,
    addPolyExtrude,
    addLoftedPrism,
    addParapetRim,
    addRibStrut,
    makeSemicircularArchGeo,
    addFoundationApron,
    addFoundationCylApron,
    addFoundationShapeApron,
    addGrandRevolvingPortal,
    addCurvedGlassWall,
    addDiagridPanel,
    makeFacadeTexture,
    makeFacadePbrMap,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
  } = ctx;

  // =========================================================================
  // SHARED DISTRICT-1 HELPER: CÉSAR PELLI GRAND ARCHED GRANITE PORTAL
  // Uses landmark's own granite material + global 0-DC street-detail materials
  // so every Brookfield tower stays strictly 3 DC!
  // =========================================================================
  function addPelliArchedPortal(parent, x, z, rotY, width, archRise, graniteMat, baseH = 4.6) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    parent.add(g);

    const innerR = Math.min(width * 0.36, archRise);
    const pierW = Math.max(1.35, (width - innerR * 2) * 0.5);
    const jambD = 1.95;

    // Carved buff-granite surround piers & molded impost capitals
    for (const side of [-1, 1]) {
      const px = side * (innerR + pierW * 0.5);
      addTintedBox(g, pierW, baseH + innerR + 1.4, jambD, 0.0, graniteMat, px, jambD * 0.5, 0xcab59c, true);
      addTintedBox(g, pierW + 0.32, 0.42, jambD + 0.24, baseH - 0.12, graniteMat, px, jambD * 0.52, 0xddccb6, false);
    }

    // Semicircular carved granite archivolt + keystone + crowning cornice
    const archRing = new THREE.Mesh(makeSemicircularArchGeo(innerR + pierW, innerR - 0.06, jambD + 0.14), graniteMat);
    archRing.position.set(0, baseH, jambD * 0.52);
    archRing.castShadow = true;
    archRing.userData.tintColor = 0xd2bfa7;
    g.add(archRing);

    // Sculpted granite keystone & horizontal entablature hood
    addTintedBox(g, 0.95, 1.35, jambD + 0.36, baseH + innerR - 0.2, graniteMat, 0, jambD * 0.54, 0xdfd0bc, false);
    addTintedBox(g, width + 0.8, 0.85, jambD + 0.32, baseH + innerR + pierW * 0.85, graniteMat, 0, jambD * 0.54, 0xd8c6b0, true);

    // Glowing semicircular transom fanlight + dark-bronze radial muntins (global 0-DC buckets!)
    const fanGlow = new THREE.Mesh(makeSemicircularArchGeo(innerR - 0.04, 0, 0.16), sharedWarmLobbyMat);
    fanGlow.position.set(0, baseH, 0.36);
    fanGlow.castShadow = false;
    g.add(fanGlow);

    const fanGlass = new THREE.Mesh(makeSemicircularArchGeo(innerR - 0.02, 0, 0.06), sharedPortalGlassMat);
    fanGlass.position.set(0, baseH, 0.56);
    fanGlass.castShadow = false;
    g.add(fanGlass);

    const fanMullionRing = new THREE.Mesh(makeSemicircularArchGeo(innerR * 0.56, innerR * 0.48, 0.18), sharedPortalStoneMat);
    fanMullionRing.position.set(0, baseH, 0.62);
    fanMullionRing.userData.tintColor = 0x3b332c;
    g.add(fanMullionRing);

    for (let s = 1; s <= 5; s++) {
      const a = (s / 6) * Math.PI;
      addRibStrut(
        g,
        [0, baseH, 0.62],
        [Math.cos(a) * innerR, baseH + Math.sin(a) * innerR, 0.62],
        0.10,
        0.14,
        sharedPortalStoneMat,
        false,
        0x3b332c
      );
    }

    // Recessed revolving-door vestibule tucked cleanly inside the granite arch!
    addGrandRevolvingPortal(g, 0, 0.05, 0, innerR * 2.0 + 0.4, baseH + 0.35, {
      frameMat: sharedPortalStoneMat,
      frameTint: 0x3c342d,
      surroundMat: graniteMat,
      surroundTint: 0xcab59c,
      accentMat: sharedPortalStoneMat,
      accentTint: 0xb69454,
      style: "modern",
      revolvingCount: innerR >= 4.2 ? 2 : 1,
      canopyDepth: 2.35,
      canopyY: 3.65,
    });
    return g;
  }

  // Helper: add perimeter vertical steel/metal corner & edge mullions along a 2D polygon ring
  function addPolyEdgeColumns(parent, pts, yBot, h, size, mat, tintColor = null, castShadow = true) {
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      addBox(parent, size, h, size, yBot, mat, px, pz, 0, castShadow, tintColor);
    }
  }

  // Helper: wrap a 2D polygon perimeter with crisp horizontal belt struts at a given Y
  function addPolyBelt(parent, pts, y, thickH, thickD, mat, tintColor = null, castShadow = false) {
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[(i + 1) % pts.length];
      addRibStrut(parent, [x0, y, z0], [x1, y, z1], thickD, thickH, mat, castShadow, tintColor);
    }
  }

  // Helper: inset a convex 2D polygon uniformly toward its centroid
  function scalePoly(pts, scale) {
    let cx = 0;
    let cz = 0;
    for (const [x, z] of pts) {
      cx += x;
      cz += z;
    }
    cx /= pts.length;
    cz /= pts.length;
    return pts.map(([x, z]) => [cx + (x - cx) * scale, cz + (z - cz) * scale]);
  }

  // Helper: create a 4-point square ring at elevation y
  function squareRing(cx, cz, halfW, halfD, y) {
    return [
      [cx - halfW, y, cz - halfD],
      [cx + halfW, y, cz - halfD],
      [cx + halfW, y, cz + halfD],
      [cx - halfW, y, cz + halfD],
    ];
  }

  // =========================================================================
  // 1. 3 WORLD TRADE CENTER (175 Greenwich Street — Exact 328.9m, BIN 1088797)
  //    Rogers Stirk Harbour + Partners (2018): Stepped glass tower with iconic
  //    external K-braced / diamond load-bearing silver-steel exoskeleton!
  //    Budget: 3 DC (glass + steel exoskeleton + glowing mechanical crown)
  // =========================================================================
  {
    const wtc3 = placeAt(40.710978, -74.01166, -0.46187);
    wtc3.name = "WTC_3_175_Greenwich";
    wtc3.userData = { heroBin: 1088797, heroName: "3 World Trade Center" };

    const wtc3SteelMat = createPatinaMetalMaterial({
      color: 0xe6edf5,
      roughness: 0.22,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.44,
      vertexColors: true,
      seed: 101.1,
    });

    const wtc3GlassTex = makeFacadeTexture({
      bg: "#bcd4e6",
      win: "#5b89ad",
      winDeep: "#2c4c68",
      mullion: "#dce8f2",
      sill: "#e2edf7",
      spandrelTint: "#7b98b2",
      cols: 10,
      rows: 20,
      winW: 0.86,
      winH: 0.78,
      horizontalBands: true,
      glassVariance: 1.0,
      rainStreaks: 0.18,
      seedOffset: 101,
    });
    const wtc3GlassEm = makeFacadeTexture({
      lit: "#e8f4ff",
      cols: 10,
      rows: 20,
      winW: 0.86,
      winH: 0.78,
      isEmissive: true,
      seedOffset: 101,
    });
    const wtc3GlassPbr = makeFacadePbrMap({
      cols: 10,
      rows: 20,
      winW: 0.86,
      winH: 0.78,
      matRough: 0.28,
      matMetal: 0.78,
      winRough: 0.06,
      winMetal: 0.64,
    });

    const wtc3GlassMat = createImperfectGlassMaterial({
      color: 0xd0e6f8,
      map: wtc3GlassTex,
      emissive: 0xdcf0ff,
      emissiveMap: wtc3GlassEm,
      roughnessMap: wtc3GlassPbr,
      metalnessMap: wtc3GlassPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.76,
      paneW: 2.2,
      paneH: 3.8,
      rollerWave: 1.08,
      iridescence: 0.40,
      metricTile: [24, 48],
      roofMat: wtc3SteelMat,
      nightEmissives,
      baseIntensity: 1.08,
      seed: 101.2,
    });

    // Exact DoITT trapezoidal podium footprint (strictly within X:[-50.49..45.63], Z:[-30.33..31.16])
    const podiumPoly = [
      [-48.8, -27.2],
      [40.4, -28.0],
      [40.4, 26.8],
      [-39.4, 27.6],
    ];
    const westPodiumPoly = [
      [-48.0, -26.4],
      [-10.0, -24.5],
      [-10.0, 25.0],
      [-39.0, 26.6],
    ];

    // 1. Flush dark-granite foundation apron (-2.4m..+0.06m)
    addFoundationShapeApron(wtc3, podiumPoly, 0.18);

    // 2. Full-site double-height retail/lobby podium (0 -> 24m) + West Greenwich St terrace wing (24 -> 68m)
    addPolyExtrude(wtc3, podiumPoly, 0.0, 24.0, wtc3GlassMat, true);
    addPolyEdgeColumns(wtc3, podiumPoly, 0.0, 24.4, 1.3, wtc3SteelMat, 0xd8e2ec);
    addPolyBelt(wtc3, podiumPoly, 23.8, 1.4, 1.15, wtc3SteelMat, 0xdce6f0, true);
    addPolyBelt(wtc3, podiumPoly, 11.4, 0.85, 0.9, wtc3SteelMat, 0x3b4450, false);

    addPolyExtrude(wtc3, westPodiumPoly, 24.0, 44.0, wtc3GlassMat, true);
    addPolyEdgeColumns(wtc3, westPodiumPoly, 24.0, 44.6, 1.15, wtc3SteelMat, 0xdde7f2);
    addPolyBelt(wtc3, westPodiumPoly, 46.0, 0.95, 0.95, wtc3SteelMat, 0xdce6f0);
    addPolyBelt(wtc3, westPodiumPoly, 68.2, 1.5, 1.15, wtc3SteelMat, 0xe2ebf4, true);

    // 3. Main 80-story Rogers Stirk Harbour stepped curtain-wall tower (X:[-10.0..+40.2], width 50.2m)
    //    Tier 1: 24m -> 218m (Z:[-27.8..+26.6], depth 54.4m)
    const tx3 = 15.1;
    addBox(wtc3, 50.2, 194.0, 54.4, 24.0, wtc3GlassMat, tx3, -0.6);
    addParapetRim(wtc3, 50.7, 54.9, 217.6, 1.8, 1.05, wtc3SteelMat, tx3, -0.6, 0xe2ebf4);

    //    Tier 2: 218m -> 280m — Iconic South (+Z) sky-terrace setback (Z:[-27.8..+16.6], depth 44.4m)
    addBox(wtc3, 50.2, 62.0, 44.4, 218.0, wtc3GlassMat, tx3, -5.6);
    addParapetRim(wtc3, 50.7, 44.9, 279.6, 1.8, 1.05, wtc3SteelMat, tx3, -5.6, 0xe2ebf4);

    //    Tier 3: 280m -> 323.5m — Iconic North (-Z) upper terrace setback (Z:[-16.8..+16.6], depth 33.4m)
    addBox(wtc3, 50.2, 43.5, 33.4, 280.0, wtc3GlassMat, tx3, -0.1);

    //    Roof Mechanical Crown Lantern & Steel Louver Screen reaching EXACT 328.9m!
    addBox(wtc3, 47.4, 4.6, 30.6, 323.5, mats.coolCrownGlow, tx3, -0.1);
    addParapetRim(wtc3, 50.6, 33.8, 323.5, 5.4, 0.85, wtc3SteelMat, tx3, -0.1, 0xe4edf6);
    // Crisp rooftop mechanical fin screen along E/W parapet edges
    for (let kz = -14.4; kz <= 14.4; kz += 3.6) {
      addBox(wtc3, 0.45, 5.2, 0.35, 323.5, wtc3SteelMat, 40.35, kz, 0, false, 0xd4dfe9);
      addBox(wtc3, 0.45, 5.2, 0.35, 323.5, wtc3SteelMat, -10.15, kz, 0, false, 0xd4dfe9);
    }

    // 4. ICONIC EXTERNAL K-BRACED / DIAMOND LOAD-BEARING STRUCTURAL STEEL EXOSKELETON
    //    Mounted proud outside East (+X, x=40.55) & West (-X, x=-10.35) facades in crisp brushed silver-steel!
    //    East full height (3 stepped zones matched seamlessly so zero struts overhang setbacks!)
    addDiagridPanel(wtc3, {
      pBL: [40.55, 24.0, -27.8],
      pBR: [40.55, 24.0, 26.6],
      pTL: [40.55, 218.0, -27.8],
      pTR: [40.55, 218.0, 26.6],
      baysX: 2,
      tiersY: 10,
      strutWidth: 1.0,
      strutDepth: 0.88,
      beltEvery: 2,
      mat: wtc3SteelMat,
      tintColor: 0xe6eef6,
    });
    addDiagridPanel(wtc3, {
      pBL: [40.55, 218.0, -27.8],
      pBR: [40.55, 218.0, 16.6],
      pTL: [40.55, 280.0, -27.8],
      pTR: [40.55, 280.0, 16.6],
      baysX: 2,
      tiersY: 4,
      strutWidth: 0.94,
      strutDepth: 0.84,
      beltEvery: 2,
      mat: wtc3SteelMat,
      tintColor: 0xe6eef6,
    });
    addDiagridPanel(wtc3, {
      pBL: [40.55, 280.0, -16.8],
      pBR: [40.55, 280.0, 16.6],
      pTL: [40.55, 323.5, -16.8],
      pTR: [40.55, 323.5, 16.6],
      baysX: 1,
      tiersY: 3,
      strutWidth: 0.92,
      strutDepth: 0.82,
      beltEvery: 1,
      mat: wtc3SteelMat,
      tintColor: 0xe6eef6,
    });

    //    West main tower exoskeleton (rising cleanly above the 68m Greenwich St terrace podium!)
    addDiagridPanel(wtc3, {
      pBL: [-10.35, 68.0, -27.8],
      pBR: [-10.35, 68.0, 26.6],
      pTL: [-10.35, 218.0, -27.8],
      pTR: [-10.35, 218.0, 26.6],
      baysX: 2,
      tiersY: 8,
      strutWidth: 1.0,
      strutDepth: 0.88,
      beltEvery: 2,
      mat: wtc3SteelMat,
      tintColor: 0xe6eef6,
    });
    addDiagridPanel(wtc3, {
      pBL: [-10.35, 218.0, -27.8],
      pBR: [-10.35, 218.0, 16.6],
      pTL: [-10.35, 280.0, -27.8],
      pTR: [-10.35, 280.0, 16.6],
      baysX: 2,
      tiersY: 4,
      strutWidth: 0.94,
      strutDepth: 0.84,
      beltEvery: 2,
      mat: wtc3SteelMat,
      tintColor: 0xe6eef6,
    });
    addDiagridPanel(wtc3, {
      pBL: [-10.35, 280.0, -16.8],
      pBR: [-10.35, 280.0, 16.6],
      pTL: [-10.35, 323.5, -16.8],
      pTR: [-10.35, 323.5, 16.6],
      baysX: 1,
      tiersY: 3,
      strutWidth: 0.92,
      strutDepth: 0.82,
      beltEvery: 1,
      mat: wtc3SteelMat,
      tintColor: 0xe6eef6,
    });

    //    West Greenwich St angled podium external K-bracing (24m -> 68m)
    addDiagridPanel(wtc3, {
      pBL: [-48.25, 24.0, -26.4],
      pBR: [-39.25, 24.0, 26.6],
      pTL: [-48.25, 68.0, -26.4],
      pTR: [-39.25, 68.0, 26.6],
      baysX: 2,
      tiersY: 2,
      strutWidth: 0.86,
      strutDepth: 0.80,
      beltEvery: 1,
      mat: wtc3SteelMat,
      tintColor: 0xe2ebf4,
    });

    //    Exposed vertical steel mega-columns & N/S horizontal transfer-truss bands
    for (const cx of [-10.3, tx3, 40.5]) {
      addBox(wtc3, 1.25, 194.5, 1.25, 24.0, wtc3SteelMat, cx, 26.65, 0, true, 0xe4edf6);
      addBox(wtc3, 1.25, 256.5, 1.25, 24.0, wtc3SteelMat, cx, -27.85, 0, true, 0xe4edf6);
      addBox(wtc3, 1.18, 106.0, 1.18, 218.0, wtc3SteelMat, cx, 16.65, 0, true, 0xe4edf6);
      addBox(wtc3, 1.18, 44.0, 1.18, 280.0, wtc3SteelMat, cx, -16.85, 0, true, 0xe4edf6);
    }
    for (const by of [68.0, 118.0, 168.0]) {
      addBox(wtc3, 51.2, 1.2, 55.2, by, wtc3SteelMat, tx3, -0.6, 0, false, 0xd8e3ee);
    }
    addBox(wtc3, 51.2, 1.15, 45.2, 249.0, wtc3SteelMat, tx3, -5.6, 0, false, 0xd8e3ee);

    // 5. Greenwich Street (-X angled face facing 9/11 Memorial) & Church Street (+X) Grand Portals
    //    Greenwich edge (-48.8,-27.2)->(-39.4,27.6): midpoint (-44.1, 0.2), outward angle -PI/2 + 0.170 rad
    addGrandRevolvingPortal(wtc3, -44.1, 0.2, -Math.PI * 0.5 + 0.170, 17.2, 11.4, {
      frameMat: wtc3SteelMat,
      frameTint: 0xe0e9f2,
      surroundMat: wtc3SteelMat,
      surroundTint: 0x38424f,
      accentMat: wtc3SteelMat,
      accentTint: 0xf0f6fc,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.3,
    });
    //    Church Street (+X face) secondary grand revolving entrance
    addGrandRevolvingPortal(wtc3, 40.3, -0.5, Math.PI * 0.5, 13.0, 9.6, {
      frameMat: wtc3SteelMat,
      frameTint: 0xe0e9f2,
      surroundMat: wtc3SteelMat,
      surroundTint: 0x38424f,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 4.0,
    });
  }

  // =========================================================================
  // 2. 4 WORLD TRADE CENTER (150 Greenwich Street — Exact 297.8m, BIN 1088795)
  //    Fumihiko Maki (2013): Razor-sharp minimalist silver-mirror parallelogram
  //    tower with crisp upper setback, super-reflective imperfect silver-blue
  //    glass, dark anodized podium & Greenwich St grand revolving portal!
  //    Budget: 3 DC (silver-mirror glass + dark/silver aluminum + crown glow)
  // =========================================================================
  {
    const wtc4 = placeAt(40.710316, -74.011994, -0.500855);
    wtc4.name = "WTC_4_150_Greenwich";
    wtc4.userData = { heroBin: 1088795, heroName: "4 World Trade Center" };

    const wtc4MetalMat = createPatinaMetalMaterial({
      color: 0xe4ebf2,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.42,
      vertexColors: true,
      seed: 102.1,
    });

    const wtc4GlassTex = makeFacadeTexture({
      bg: "#c7d7e6",
      win: "#7aa0be",
      winDeep: "#4b7191",
      mullion: "#dce7f2",
      sill: "#e4eef7",
      spandrelTint: "#9eb8ce",
      cols: 12,
      rows: 20,
      winW: 0.90,
      winH: 0.80,
      horizontalRibbon: true,
      glassVariance: 1.05,
      rainStreaks: 0.14,
      seedOffset: 102,
    });
    const wtc4GlassEm = makeFacadeTexture({
      lit: "#e2f2ff",
      cols: 12,
      rows: 20,
      winW: 0.90,
      winH: 0.80,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 102,
    });
    const wtc4GlassPbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.90,
      winH: 0.80,
      horizontalRibbon: true,
      matRough: 0.20,
      matMetal: 0.82,
      winRough: 0.045,
      winMetal: 0.72,
    });

    const wtc4MirrorGlassMat = createImperfectGlassMaterial({
      color: 0xd8e8f6,
      map: wtc4GlassTex,
      emissive: 0xd8eeff,
      emissiveMap: wtc4GlassEm,
      roughnessMap: wtc4GlassPbr,
      metalnessMap: wtc4GlassPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.88,
      paneW: 2.0,
      paneH: 3.7,
      rollerWave: 1.15,
      iridescence: 0.45,
      metricTile: [22, 46],
      roofMat: wtc4MetalMat,
      nightEmissives,
      baseIntensity: 1.02,
      seed: 102.2,
    });

    // Exact DoITT trapezoidal footprint (strictly within X:[-44.79..39.18], Z:[-30.22..30.98])
    const podiumPoly4 = [
      [-43.6, -25.4],
      [-31.4, -29.4],
      [36.4, -28.6],
      [38.2, 30.0],
      [-31.4, 29.4],
    ];
    // Lower/Mid Maki chamfered silver-mirror trapezoid (25m -> 212m)
    const lowerTowerPoly4 = [
      [-42.6, -24.4],
      [-31.0, -25.0],
      [27.8, -25.6],
      [28.6, 29.0],
      [-31.2, 28.4],
    ];
    // Upper Maki razor-sharp setback trapezoid-parallelogram (212m -> 289.2m)
    const upperTowerPoly4 = [
      [-31.2, -24.2],
      [27.8, -24.8],
      [28.6, 29.0],
      [-31.2, 28.4],
    ];

    // 1. Flush dark-granite foundation apron (-2.4m..+0.06m)
    addFoundationShapeApron(wtc4, podiumPoly4, 0.18);

    // 2. Dark anodized aluminum retail & lobby podium (0 -> 25.0m)
    addPolyExtrude(wtc4, podiumPoly4, 0.0, 25.0, wtc4MirrorGlassMat, true);
    addPolyEdgeColumns(wtc4, podiumPoly4, 0.0, 25.6, 1.3, wtc4MetalMat, 0x2c333d);
    addPolyBelt(wtc4, podiumPoly4, 10.6, 0.9, 0.95, wtc4MetalMat, 0x2c333d, false);
    addPolyBelt(wtc4, podiumPoly4, 25.1, 1.5, 1.25, wtc4MetalMat, 0x303843, true);

    // Rhythmic vertical dark anodized podium mullions along Greenwich St (-X) & Church St (+X)
    for (let i = 1; i <= 7; i++) {
      const f = i / 8;
      // Greenwich angled edge (-43.6,-25.4) -> (-31.4,29.4)
      const gx = -43.6 + f * 12.2;
      const gz = -25.4 + f * 54.8;
      addBox(wtc4, 0.55, 24.8, 0.55, 0.0, wtc4MetalMat, gx, gz, 0, false, 0x2a313b);
      // Church St edge (36.4,-28.6) -> (38.2,30.0)
      const cx = 36.4 + f * 1.8;
      const cz = -28.6 + f * 58.6;
      addBox(wtc4, 0.55, 24.8, 0.55, 0.0, wtc4MetalMat, cx, cz, 0, false, 0x2a313b);
    }

    // 3. Lower/Mid Silver-Mirror Parallelogram Tower (25.0m -> 212.0m)
    addPolyExtrude(wtc4, lowerTowerPoly4, 25.0, 187.0, wtc4MirrorGlassMat, true);
    addPolyEdgeColumns(wtc4, lowerTowerPoly4, 25.0, 187.4, 0.62, wtc4MetalMat, 0xe2eaf2, false);
    // Razor-crisp dark recessed mechanical louver reveal at mid-height (146m) + 56th-floor setback coping (212m)
    addPolyBelt(wtc4, lowerTowerPoly4, 146.5, 2.2, 0.65, wtc4MetalMat, 0x3b4552, false);
    addPolyBelt(wtc4, lowerTowerPoly4, 212.2, 1.35, 1.05, wtc4MetalMat, 0xe4ecf5, true);

    // 4. Iconic Maki Upper Setback Slab (212.0m -> 289.2m)
    addPolyExtrude(wtc4, upperTowerPoly4, 212.0, 77.2, wtc4MirrorGlassMat, true);
    addPolyEdgeColumns(wtc4, upperTowerPoly4, 212.0, 85.8, 0.62, wtc4MetalMat, 0xe6eef7, false);

    // 5. Razor-Sharp Silver Crown Parapet Screen & Recessed Glowing Mechanical Lantern -> EXACT 297.8m!
    const crownGlowPoly4 = scalePoly(upperTowerPoly4, 0.92);
    addPolyExtrude(wtc4, crownGlowPoly4, 289.2, 7.6, mats.coolCrownGlow, false);
    addPolyBelt(wtc4, upperTowerPoly4, 289.6, 1.1, 0.85, wtc4MetalMat, 0xdce6f0, false);
    addPolyBelt(wtc4, upperTowerPoly4, 297.3, 1.0, 0.95, wtc4MetalMat, 0xeaf2fa, true);

    // Fine vertical silver-aluminum parapet louver blades wrapping the crown
    for (let e = 0; e < upperTowerPoly4.length; e++) {
      const [x0, z0] = upperTowerPoly4[e];
      const [x1, z1] = upperTowerPoly4[(e + 1) % upperTowerPoly4.length];
      const fins = 10;
      for (let k = 1; k < fins; k++) {
        const t = k / fins;
        addBox(wtc4, 0.42, 8.2, 0.42, 289.2, wtc4MetalMat, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0, false, 0xdce6f0);
      }
    }

    // 6. Greenwich Street (-X angled face facing 9/11 Memorial) & Church Street (+X) Grand Portals
    //    Greenwich edge (-43.6,-25.4)->(-31.4,29.4): midpoint (-37.5, +2.0), outward angle -PI/2 + 0.219 rad
    addGrandRevolvingPortal(wtc4, -37.5, 2.0, -Math.PI * 0.5 + 0.219, 16.4, 10.6, {
      frameMat: wtc4MetalMat,
      frameTint: 0x343c47,
      surroundMat: wtc4MetalMat,
      surroundTint: 0x262d36,
      accentMat: wtc4MetalMat,
      accentTint: 0xdce6f0,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.3,
      canopyY: 4.2,
    });
    addGrandRevolvingPortal(wtc4, 37.3, 0.7, Math.PI * 0.5 - 0.031, 12.6, 9.4, {
      frameMat: wtc4MetalMat,
      frameTint: 0x343c47,
      surroundMat: wtc4MetalMat,
      surroundTint: 0x262d36,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 3. 7 WORLD TRADE CENTER (250 Greenwich Street — Exact 226.5m, BIN 1086510)
  //    SOM / David Childs + James Carpenter (2006): Ultra-clear parallelogram
  //    glass tower rising above a brushed-stainless steel louvered/cable-net
  //    Con Ed transformer podium, glowing roof parapet crown & Greenwich lobby!
  //    Budget: 3 DC (ultra-clear glass + brushed stainless + glowing crown)
  // =========================================================================
  {
    const wtc7 = placeAt(40.713414, -74.012075, -0.187785);
    wtc7.name = "WTC_7_250_Greenwich";
    wtc7.userData = { heroBin: 1086510, heroName: "7 World Trade Center" };

    const wtc7StainlessMat = createPatinaMetalMaterial({
      color: 0xe8eff6,
      roughness: 0.20,
      metalness: 0.86,
      patina: 0.0,
      envMapIntensity: 1.50,
      vertexColors: true,
      seed: 103.1,
    });

    const wtc7GlassTex = makeFacadeTexture({
      bg: "#c4d8e8",
      win: "#5b8bb0",
      winDeep: "#2c506e",
      mullion: "#e2edf7",
      sill: "#e8f1fa",
      spandrelTint: "#8ca4b9",
      cols: 10,
      rows: 18,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      glassVariance: 1.0,
      rainStreaks: 0.16,
      seedOffset: 103,
    });
    const wtc7GlassEm = makeFacadeTexture({
      lit: "#e6f5ff",
      cols: 10,
      rows: 18,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 103,
    });
    const wtc7GlassPbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      matRough: 0.22,
      matMetal: 0.84,
      winRough: 0.055,
      winMetal: 0.65,
    });

    const wtc7GlassMat = createImperfectGlassMaterial({
      color: 0xd4eafc,
      map: wtc7GlassTex,
      emissive: 0xdcf2ff,
      emissiveMap: wtc7GlassEm,
      roughnessMap: wtc7GlassPbr,
      metalnessMap: wtc7GlassPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.78,
      paneW: 2.1,
      paneH: 3.7,
      rollerWave: 1.06,
      iridescence: 0.40,
      metricTile: [24, 48],
      roofMat: wtc7StainlessMat,
      nightEmissives,
      baseIntensity: 1.08,
      seed: 103.2,
    });

    // Exact DoITT parallelogram footprint (strictly within X:[-24.6..24.54], Z:[-39.44..39.52])
    const para7 = [
      [-24.2, -38.8],
      [24.2, -21.6],
      [24.2, 38.8],
      [-24.2, 21.6],
    ];
    const para7Core = scalePoly(para7, 0.975);
    const para7CrownGlow = scalePoly(para7, 0.935);

    // 1. Flush dark-granite foundation apron (-2.4m..+0.06m)
    addFoundationShapeApron(wtc7, para7, 0.18);

    // 2. Double-height ultra-clear cable-net glass lobby (0 -> 11.5m)
    addPolyExtrude(wtc7, para7Core, 0.0, 11.5, wtc7GlassMat, true);
    addPolyBelt(wtc7, para7, 11.4, 1.05, 1.0, wtc7StainlessMat, 0xe4edf6, true);

    // 3. ICONIC Brushed-Stainless Steel Louvered Con Edison Transformer Podium (11.5m -> 41.5m)
    //    Dark-pewter recessed louver plenum core + bright vertical stainless steel fins & horizontal cable bands!
    addPolyExtrude(wtc7, para7Core, 11.5, 30.0, wtc7StainlessMat, true, 0x7d8b99);
    for (let e = 0; e < para7.length; e++) {
      const [x0, z0] = para7[e];
      const [x1, z1] = para7[(e + 1) % para7.length];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const count = Math.max(8, Math.round(segLen / 4.2));
      const ang = Math.atan2(x1 - x0, z1 - z0);
      for (let k = 0; k <= count; k++) {
        const t = k / count;
        const fx = x0 + (x1 - x0) * t;
        const fz = z0 + (z1 - z0) * t;
        addBox(wtc7, 0.85, 29.8, 0.32, 11.6, wtc7StainlessMat, fx, fz, ang, true, 0xeef5fc);
      }
    }
    for (const ly of [16.5, 21.5, 26.5, 31.5, 36.5, 41.2]) {
      addPolyBelt(wtc7, para7, ly, 0.45, 0.72, wtc7StainlessMat, 0xe8f0f8, false);
    }

    //    Signature SOM illuminated cool-white podium-to-tower transition reveal (41.5m -> 43.4m)
    addPolyExtrude(wtc7, para7CrownGlow, 41.5, 1.9, mats.coolCrownGlow, false);
    addPolyBelt(wtc7, para7, 43.5, 0.9, 0.9, wtc7StainlessMat, 0xe6eef6, true);

    // 4. Ultra-Clear Parallelogram Glass Curtain-Wall Tower (43.4m -> 217.6m)
    addPolyExtrude(wtc7, para7, 43.4, 174.2, wtc7GlassMat, true);
    addPolyEdgeColumns(wtc7, para7, 0.0, 226.5, 0.92, wtc7StainlessMat, 0xeaf2fa, true);
    for (const sy of [118.0, 172.0]) {
      addPolyBelt(wtc7, para7, sy, 0.85, 0.62, wtc7StainlessMat, 0xd8e4ef, false);
    }

    // 5. Crisp Glowing Roof Parapet Crown (217.6m -> 226.5m EXACT!)
    addPolyExtrude(wtc7, para7CrownGlow, 217.6, 8.3, mats.coolCrownGlow, false);
    addPolyBelt(wtc7, para7, 217.8, 0.95, 0.88, wtc7StainlessMat, 0xe4edf6, false);
    addPolyBelt(wtc7, para7, 226.0, 1.0, 0.98, wtc7StainlessMat, 0xf0f6fc, true);
    for (let e = 0; e < para7.length; e++) {
      const [x0, z0] = para7[e];
      const [x1, z1] = para7[(e + 1) % para7.length];
      const count = 9;
      for (let k = 1; k < count; k++) {
        const t = k / count;
        addBox(wtc7, 0.36, 8.6, 0.36, 217.6, wtc7StainlessMat, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0, false, 0xe4edf6);
      }
    }

    // 6. Greenwich Street (+X) & Vesey Street (+Z slanted) Double-Height Glass Lobby Entrances
    addGrandRevolvingPortal(wtc7, 24.0, 8.6, Math.PI * 0.5, 15.6, 10.6, {
      frameMat: wtc7StainlessMat,
      frameTint: 0xe6eff8,
      surroundMat: wtc7StainlessMat,
      surroundTint: 0xbac7d4,
      accentMat: wtc7StainlessMat,
      accentTint: 0xf4f9ff,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.3,
      canopyY: 4.2,
    });
    //    Vesey Street (+Z slanted edge (-24.2,21.6)->(24.2,38.8): midpoint (0, 30.2), outward rotY -0.3414 rad)
    addGrandRevolvingPortal(wtc7, 0.0, 30.0, -0.3414, 14.4, 10.2, {
      frameMat: wtc7StainlessMat,
      frameTint: 0xe6eff8,
      surroundMat: wtc7StainlessMat,
      surroundTint: 0xbac7d4,
      accentMat: wtc7StainlessMat,
      accentTint: 0xf4f9ff,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.1,
      canopyY: 4.1,
    });
  }

  // =========================================================================
  // SHARED BROOKFIELD PLACE (WORLD FINANCIAL CENTER) CÉSAR PELLI MATERIAL SUITE
  // Warm rose-buff granite + reflective sky-blue/grey glass + verdigris copper!
  // =========================================================================
  const pelliGraniteMat = createWeatheredStoneMaterial({
    color: 0xdcc9b2,
    roughness: 0.76,
    metalness: 0.05,
    envMapIntensity: 0.62,
    weathering: 0.54,
    blockW: 1.75,
    blockH: 0.68,
    vertexColors: true,
    seed: 104.1,
  });

  const pelliTex = makeFacadeTexture({
    bg: "#cdb8a0",
    win: "#365066",
    winDeep: "#1d2e3d",
    mullion: "#bda78e",
    sill: "#e2d3bf",
    lit: "#ffe3a8",
    spandrelTint: "#bda78e",
    cols: 8,
    rows: 14,
    winW: 0.62,
    winH: 0.56,
    verticalRibs: true,
    ribWidth: 0.14,
    horizontalBands: true,
    glassVariance: 1.0,
    rainStreaks: 0.48,
    seedOffset: 104,
  });
  const pelliEm = makeFacadeTexture({
    lit: "#ffe3a4",
    cols: 8,
    rows: 14,
    winW: 0.62,
    winH: 0.56,
    isEmissive: true,
    seedOffset: 104,
  });
  const pelliPbr = makeFacadePbrMap({
    cols: 8,
    rows: 14,
    winW: 0.62,
    winH: 0.56,
    matRough: 0.78,
    matMetal: 0.05,
    winRough: 0.09,
    winMetal: 0.62,
  });

  const pelliFacadeMat = createWeatheredStoneMaterial({
    color: 0xffffff,
    map: pelliTex,
    emissive: 0xffe0a0,
    emissiveMap: pelliEm,
    roughnessMap: pelliPbr,
    metalnessMap: pelliPbr,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.42,
    weathering: 0.52,
    metricTile: [22, 44],
    roofMat: pelliGraniteMat,
    nightEmissives,
    baseIntensity: 1.14,
    seed: 104.2,
  });

  // Unmistakable Brookfield Place Patinated Verdigris Green-Copper Crown Material
  const pelliCopperMat = createPatinaMetalMaterial({
    color: 0x5ea892,
    roughness: 0.36,
    metalness: 0.44,
    patina: 0.88,
    patinaColor: 0x4b947e,
    envMapIntensity: 1.10,
    vertexColors: true,
    seed: 104.3,
  });

  // Shared helper: César Pelli cruciform stepped granite shoulder piers & recessed corner notches
  function addPelliTowerShaft(parent, cx, cz, lowerW, midW, upperW, yPodium, yMid, yUpper, yAttic) {
    // Lower main shaft with bold stepped corner pilasters
    addBox(parent, lowerW, yMid - yPodium, lowerW, yPodium, pelliFacadeMat, cx, cz);
    addParapetRim(parent, lowerW + 0.6, lowerW + 0.6, yMid - 0.3, 1.5, 1.2, pelliGraniteMat, cx, cz, 0xd8c4ad);
    // Horizontal granite belt course at mid-lower shaft
    const yBelt = yPodium + (yMid - yPodium) * 0.5;
    addBox(parent, lowerW + 0.9, 1.1, lowerW + 0.9, yBelt, pelliGraniteMat, cx, cz, 0, false, 0xd4bfa7);

    // Mid shaft with unmistakable Pelli stepped shoulder reliefs
    addBox(parent, midW, yUpper - yMid, midW, yMid, pelliFacadeMat, cx, cz);
    const shSpan = midW * 0.74;
    const shProud = midW + 2.2;
    addBox(parent, shProud, (yUpper - yMid) * 0.84, shSpan, yMid, pelliFacadeMat, cx, cz);
    addBox(parent, shSpan, (yUpper - yMid) * 0.84, shProud, yMid, pelliFacadeMat, cx, cz);
    addParapetRim(parent, midW + 0.6, midW + 0.6, yUpper - 0.3, 1.6, 1.2, pelliGraniteMat, cx, cz, 0xdac7b0);

    // Upper stepped attic block
    addBox(parent, upperW, yAttic - yUpper, upperW, yUpper, pelliFacadeMat, cx, cz);
    addParapetRim(parent, upperW + 0.7, upperW + 0.7, yAttic - 0.35, 1.6, 1.15, pelliGraniteMat, cx, cz, 0xddcbb4);

    // Sculpted corner granite quoins along the upper shoulder
    const qOff = upperW * 0.5 - 0.9;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(parent, 2.2, yAttic - yUpper + 1.2, 2.2, yUpper, pelliGraniteMat, cx + sx * qOff, cz + sz * qOff, 0, false, 0xcbb59d);
      }
    }
  }

  // Shared helper: César Pelli octagonal copper-domed Gatehouse Pavilion (framing Liberty St!)
  function addPelliDomedGatehouse(parent, cx, cz, octR, yBase, yDrum, yApex) {
    const octPts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      octPts.push([cx + Math.cos(a) * octR, cz + Math.sin(a) * octR]);
    }
    addFoundationShapeApron(parent, octPts, 0.2);
    addPolyExtrude(parent, octPts, yBase, yDrum - yBase, pelliFacadeMat, true);
    addPolyBelt(parent, octPts, yDrum - 0.3, 1.4, 1.15, pelliGraniteMat, 0xd8c5ae, true);
    const drumPts = scalePoly(octPts, 0.90);
    addPolyExtrude(parent, drumPts, yDrum, 2.4, pelliGraniteMat, true, 0xd0bca4);

    // Patinated green-copper octagonal-ribbed dome
    const domeR = octR * 0.84;
    const domeH = yApex - (yDrum + 2.2);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(domeR, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      pelliCopperMat
    );
    dome.scale.set(1.0, domeH / domeR, 1.0);
    dome.position.set(cx, yDrum + 2.1, cz);
    dome.castShadow = true;
    dome.receiveShadow = true;
    parent.add(dome);
    addCyl(parent, 0.45, 1.35, 1.4, 10, yApex - 1.4, pelliCopperMat, cx, cz, true, 0x4b8d79);
  }

  // =========================================================================
  // 4. BROOKFIELD PLACE / 200 VESEY STREET (3 WFC — Exact 225.2m, BIN 1000059)
  //    César Pelli (1986): Tallest Brookfield tower crowned by its unmistakable
  //    patinated green-copper 4-sided PYRAMID roof & Vesey St arched portal!
  //    Budget: 3 DC (pelliFacadeMat + pelliGraniteMat + pelliCopperMat)
  // =========================================================================
  {
    const b200v = placeAt(40.713577, -74.014855, -0.513342);
    b200v.name = "Brookfield_200_Vesey_3WFC";
    b200v.userData = { heroBin: 1000059, heroName: "200 Vesey Street (3 World Financial Center)" };

    // Exact verified DoITT footprint polygon (within X:[-44.61..44.60], Z:[-42.26..45.08])
    const podium200v = [
      [-34.6, -41.2],
      [28.2, -39.8],
      [34.2, -13.6],
      [41.8, 6.2],
      [36.6, 34.4],
      [32.4, 41.2],
      [-34.4, 38.8],
    ];

    // 1. Flush dark-granite foundation apron (-2.4m..+0.06m)
    addFoundationShapeApron(b200v, podium200v, 0.18);

    // 2. Warm-buff granite & glass stepped podium (0 -> 18m full plinth, 18 -> 38m stepped base)
    addPolyExtrude(b200v, podium200v, 0.0, 18.0, pelliFacadeMat, true);
    addPolyBelt(b200v, podium200v, 18.0, 1.4, 1.1, pelliGraniteMat, 0xd8c4ad, true);
    addPolyExtrude(b200v, scalePoly(podium200v, 0.92), 18.0, 20.0, pelliFacadeMat, true);
    addPolyBelt(b200v, scalePoly(podium200v, 0.92), 38.0, 1.5, 1.2, pelliGraniteMat, 0xd8c4ad, true);

    // 3. Rhythmic stepped Pelli tower shaft centered at (-2.0, +2.0) (38m -> 197m)
    const cx = -2.0;
    const cz = 2.0;
    addPelliTowerShaft(b200v, cx, cz, 63.0, 54.6, 46.8, 38.0, 102.0, 180.0, 197.0);

    // Upper granite pyramid plinth collar (197m -> 203.2m)
    addBox(b200v, 42.4, 6.2, 42.4, 197.0, pelliGraniteMat, cx, cz, 0, true, 0xd2bda6);
    addParapetRim(b200v, 43.0, 43.0, 202.8, 1.1, 0.95, pelliCopperMat, cx, cz, 0x4b8f7a);

    // 4. UNMISTAKABLE PATINATED GREEN-COPPER 4-SIDED PYRAMID ROOF (203.2m -> 225.2m EXACT!)
    const yPyrBot = 203.2;
    const yPyrApex = 224.2;
    const pyrBot = squareRing(cx, cz, 21.0, 21.0, yPyrBot);
    const pyrTop = squareRing(cx, cz, 0.75, 0.75, yPyrApex);
    addLoftedPrism(b200v, pyrBot, pyrTop, pelliCopperMat, true, 0x5ea892, true);

    // Raised standing-seam copper hip ribs + horizontal stepped batten courses + apex finial -> 225.2m
    for (let i = 0; i < 4; i++) {
      addRibStrut(b200v, pyrBot[i], pyrTop[i], 0.72, 0.72, pelliCopperMat, true, 0x468874);
      // Mid-slope standing-seam vertical rib on each of the 4 triangular faces
      const j = (i + 1) % 4;
      const bMid = [(pyrBot[i][0] + pyrBot[j][0]) * 0.5, yPyrBot, (pyrBot[i][2] + pyrBot[j][2]) * 0.5];
      const tMid = [(pyrTop[i][0] + pyrTop[j][0]) * 0.5, yPyrApex, (pyrTop[i][2] + pyrTop[j][2]) * 0.5];
      addRibStrut(b200v, bMid, tMid, 0.45, 0.45, pelliCopperMat, false, 0x4d927c);
    }
    for (const frac of [0.32, 0.64]) {
      const s = 21.0 * (1 - frac) + 0.75 * frac + 0.15;
      const yb = yPyrBot + (yPyrApex - yPyrBot) * frac;
      addPolyBelt(
        b200v,
        [
          [cx - s, cz - s],
          [cx + s, cz - s],
          [cx + s, cz + s],
          [cx - s, cz + s],
        ],
        yb,
        0.38,
        0.38,
        pelliCopperMat,
        0x44836f,
        false
      );
    }
    addCyl(b200v, 0.22, 0.85, 1.0, 8, 224.2, pelliCopperMat, cx, cz, true, 0x498a76);

    // 5. Vesey Street (-Z) & West Street (+X) Grand Arched Granite Portals
    addPelliArchedPortal(b200v, -2.5, -40.5, Math.PI, 15.6, 5.2, pelliGraniteMat, 4.8);
    addPelliArchedPortal(b200v, 38.4, 2.0, Math.PI * 0.5, 13.8, 4.6, pelliGraniteMat, 4.6);
  }

  // =========================================================================
  // 5a. BROOKFIELD PLACE / 225 LIBERTY STREET (2 WFC — Exact 196.6m, BIN 1000058)
  //     César Pelli (1987): Warm granite & glass setback tower crowned by its
  //     unmistakable patinated green-copper DOME roof + SE Octagonal Domed Gatehouse!
  //     Budget: 3 DC (pelliFacadeMat + pelliGraniteMat + pelliCopperMat)
  // =========================================================================
  {
    const b225l = placeAt(40.712333, -74.015338, -0.279153);
    b225l.name = "Brookfield_225_Liberty_2WFC";
    b225l.userData = { heroBin: 1000058, heroName: "225 Liberty Street (2 WFC)" };

    const cx = -14.5;
    const cz = -16.5;

    // 1. Flush dark-granite foundation aprons (-2.4m..+0.06m) strictly within DoITT footprint
    addFoundationApron(b225l, 62.0, 62.0, cx, cz);
    addFoundationApron(b225l, 18.0, 78.0, 27.2, 7.0); // East West St gallery wing (X:[18.2..36.2], Z:[-32..46])
    addFoundationApron(b225l, 15.0, 24.0, -53.5, -24.0); // NW Hudson terrace wing

    // 2. Podium base volumes (0 -> 40m main, 0 -> 38m East gallery wing, 0 -> 18m NW plaza loggia)
    addBox(b225l, 62.0, 40.0, 62.0, 0.0, pelliFacadeMat, cx, cz);
    addParapetRim(b225l, 62.6, 62.6, 39.6, 1.6, 1.15, pelliGraniteMat, cx, cz, 0xd8c4ad);

    addBox(b225l, 18.0, 38.0, 78.0, 0.0, pelliFacadeMat, 27.2, 7.0);
    addParapetRim(b225l, 18.4, 78.4, 37.6, 1.5, 1.05, pelliGraniteMat, 27.2, 7.0, 0xd8c4ad);

    addBox(b225l, 15.0, 18.0, 24.0, 0.0, pelliFacadeMat, -53.5, -24.0);
    addParapetRim(b225l, 15.4, 24.4, 17.6, 1.4, 1.0, pelliGraniteMat, -53.5, -24.0, 0xd8c4ad);

    // 3. Rhythmic stepped Pelli main tower shaft (40m -> 174m)
    addPelliTowerShaft(b225l, cx, cz, 60.0, 53.6, 46.0, 40.0, 102.0, 158.0, 174.0);

    // Chamfered octagonal granite drum base (174m -> 179.4m) supporting the iconic copper dome!
    const drumOct = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      drumOct.push([cx + Math.cos(a) * 22.8, cz + Math.sin(a) * 22.8]);
    }
    addPolyExtrude(b225l, drumOct, 174.0, 5.4, pelliGraniteMat, true, 0xd4bfa8);
    addPolyBelt(b225l, drumOct, 179.2, 1.15, 0.95, pelliCopperMat, 0x4b8f7a, true);

    // 4. UNMISTAKABLE PATINATED GREEN-COPPER DOME ROOF (179.2m -> 196.6m EXACT!)
    const domeR = 20.8;
    const domeH = 16.0; // Dome body 179.2 -> 195.2m + lantern finial -> 196.6m
    const mainDome = new THREE.Mesh(
      new THREE.SphereGeometry(domeR, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      pelliCopperMat
    );
    mainDome.scale.set(1.0, domeH / domeR, 1.0);
    mainDome.position.set(cx, 179.2, cz);
    mainDome.castShadow = true;
    mainDome.receiveShadow = true;
    b225l.add(mainDome);

    // 12 crisp radial standing-seam copper ribs arcing cleanly over the dome + horizontal drip ring
    const ribSegs = 6;
    for (let r = 0; r < 12; r++) {
      const az = (r / 12) * Math.PI * 2;
      const ca = Math.cos(az);
      const sa = Math.sin(az);
      for (let s = 0; s < ribSegs; s++) {
        const p0 = (s / ribSegs) * (Math.PI * 0.48);
        const p1 = ((s + 1) / ribSegs) * (Math.PI * 0.48);
        const r0 = domeR * Math.cos(p0) + 0.16;
        const r1 = domeR * Math.cos(p1) + 0.16;
        const y0 = 179.2 + domeH * Math.sin(p0);
        const y1 = 179.2 + domeH * Math.sin(p1);
        addRibStrut(
          b225l,
          [cx + ca * r0, y0, cz + sa * r0],
          [cx + ca * r1, y1, cz + sa * r1],
          0.42,
          0.42,
          pelliCopperMat,
          false,
          0x468773
        );
      }
    }
    // Sculpted copper cupola lantern finial reaching EXACT 196.6m!
    addCyl(b225l, 2.2, 3.0, 0.9, 12, 194.8, pelliCopperMat, cx, cz, true, 0x4a8e79);
    addCyl(b225l, 0.35, 1.55, 0.9, 10, 195.7, pelliCopperMat, cx, cz, true, 0x458470);

    // 5. Iconic SE North Octagonal Domed Gatehouse Pavilion (framing Liberty St, cx=+35.0, cz=+64.5, 50m!)
    addPelliDomedGatehouse(b225l, 35.0, 64.5, 14.2, 0.0, 40.0, 50.4);

    // 6. West Street (+X) & Hudson River Esplanade (-X) Grand Arched Stone Portals
    addPelliArchedPortal(b225l, 36.2, -6.0, Math.PI * 0.5, 15.0, 4.9, pelliGraniteMat, 4.8);
    addPelliArchedPortal(b225l, -45.5, -16.5, -Math.PI * 0.5, 14.4, 4.8, pelliGraniteMat, 4.6);
  }

  // =========================================================================
  // 5b. THE WINTER GARDEN ATRIUM (220 Vesey St — Exact 36.6m, BIN 1087217)
  //     César Pelli (1988): Iconic tiered stepped curved glass barrel-vault
  //     atrium with white-steel arched ribs, Hudson River semicircular glass
  //     curtain wall, eastern West St glass rotunda & 12 interior palm trees!
  //     Budget: 4 DC (curved imperfect glass + white steel + granite + palms)
  // =========================================================================
  const wgSteelMat = createPatinaMetalMaterial({
    color: 0xf0f4f8,
    roughness: 0.24,
    metalness: 0.68,
    patina: 0.0,
    envMapIntensity: 1.32,
    vertexColors: true,
    seed: 105.1,
  });

  const wgGlassTex = makeFacadeTexture({
    bg: "#c8e0f2",
    win: "#6fa6ce",
    winDeep: "#3d7299",
    mullion: "#eef4fa",
    sill: "#eef4fa",
    cols: 12,
    rows: 16,
    winW: 0.88,
    winH: 0.84,
    horizontalBands: true,
    glassVariance: 0.9,
    rainStreaks: 0.12,
    seedOffset: 105,
  });
  const wgGlassEm = makeFacadeTexture({
    lit: "#ffebc2",
    cols: 12,
    rows: 16,
    winW: 0.88,
    winH: 0.84,
    isEmissive: true,
    seedOffset: 105,
  });
  const wgGlassPbr = makeFacadePbrMap({
    cols: 12,
    rows: 16,
    winW: 0.88,
    winH: 0.84,
    matRough: 0.24,
    matMetal: 0.72,
    winRough: 0.055,
    winMetal: 0.66,
  });

  // Translucent sky-reflecting imperfect curved glass (roofMat: null so barrel zenith stays 100% glass!)
  const wgGlassMat = createImperfectGlassMaterial({
    color: 0xcce4f6,
    map: wgGlassTex,
    emissive: 0xffdf9c,
    emissiveMap: wgGlassEm,
    roughnessMap: wgGlassPbr,
    metalnessMap: wgGlassPbr,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.84,
    paneW: 2.0,
    paneH: 2.6,
    rollerWave: 0.96,
    iridescence: 0.42,
    metricTile: [22, 32],
    roofMat: null,
    nightEmissives,
    dayBase: 0.08,
    baseIntensity: 1.38,
    transparent: true,
    opacity: 0.64,
    depthWrite: false,
    seed: 105.2,
  });

  {
    const wg = placeAt(40.713036, -74.015214, -0.504458);
    wg.name = "Brookfield_Winter_Garden_Atrium";
    wg.userData = { heroBin: 1087217, heroName: "Winter Garden Atrium" };

    const navZ = -3.8; // Center Z of the 36m-wide glass barrel vault nave (Z:[-22.0..+14.4], strictly inside DoITT!)

    // 1. Flush dark-granite foundation aprons (-2.4m..+0.06m) under nave + connector + East West St glass rotunda
    addFoundationApron(wg, 66.0, 36.6, -8.0, navZ);
    addFoundationApron(wg, 14.0, 24.0, 31.0, -7.2);
    addFoundationCylApron(wg, 10.2, 10.2, 24, 45.2, -8.2);

    // 2. Warm buff granite base arcade walls along North & South flanks (0 -> 9.4m) + marble interior floor
    addBox(wg, 65.4, 9.4, 3.0, 0.0, pelliGraniteMat, -8.0, navZ - 16.9, 0, true, 0xd4c0a8);
    addBox(wg, 65.4, 9.4, 3.0, 0.0, pelliGraniteMat, -8.0, navZ + 16.9, 0, true, 0xd4c0a8);
    addBox(wg, 65.0, 0.5, 32.4, 0.0, pelliGraniteMat, -8.0, navZ, 0, false, 0xe8dcc8); // Polished marble atrium floor

    // Interior iconic Grand Curved Marble Staircase ascending east toward West St mezzanine!
    for (let st = 0; st < 8; st++) {
      const sx = 6.0 + st * 2.0;
      const sh = (st + 1) * 0.72;
      addBox(wg, 2.1, sh, 18.6 - st * 0.5, 0.2, pelliGraniteMat, sx, navZ, 0, false, 0xede3d2);
    }
    // Warm glowing interior mezzanine balcony deck & arcade light strips (0-DC global warm lobby glow!)
    addTintedBox(wg, 63.0, 0.45, 3.4, 8.8, sharedWarmLobbyMat, -8.0, navZ - 15.0, null, false);
    addTintedBox(wg, 63.0, 0.45, 3.4, 8.8, sharedWarmLobbyMat, -8.0, navZ + 15.0, null, false);
    addTintedBox(wg, 5.5, 5.2, 20.0, 0.4, sharedWarmLobbyMat, 23.0, navZ, null, false);

    // 3. 12 ICONIC INTERIOR WASHINGTONIA PALM TREES visible right through the glass barrel vault!
    const palmCols = [-31, -21, -11, -1];
    const palmRows = [navZ - 9.8, navZ - 3.3, navZ + 3.3, navZ + 9.8];
    for (let ci = 0; ci < palmCols.length; ci++) {
      for (let ri = 0; ri < palmRows.length; ri++) {
        if ((ci === 3 && (ri === 1 || ri === 2)) || (ci === 0 && (ri === 1 || ri === 2))) continue; // Keep central waterfront vista clear!
        const px = palmCols[ci];
        const pz = palmRows[ri];
        const ph = 13.0 + ((ci * 3 + ri) % 3) * 1.4;
        // Granite planter plinth + slender beige palm trunk (pelliGraniteMat)
        addBox(wg, 2.2, 0.9, 2.2, 0.3, pelliGraniteMat, px, pz, 0, false, 0xcab49b);
        addCyl(wg, 0.22, 0.34, ph, 7, 1.1, pelliGraniteMat, px, pz, false, 0x9b8267);
        // Lush palm crown fronds (ctx.mats.foliage)
        const crownY = 1.1 + ph;
        for (let f = 0; f < 6; f++) {
          const fa = (f / 6) * Math.PI * 2 + ci * 0.4;
          const frond = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.24, 3.2), mats.foliage);
          frond.position.set(px + Math.sin(fa) * 1.38, crownY + 0.35, pz + Math.cos(fa) * 1.38);
          frond.rotation.y = fa;
          frond.rotation.x = 0.28;
          frond.castShadow = false;
          frond.userData.tintColor = f % 2 === 0 ? 0x4b8f44 : 0x5da152;
          wg.add(frond);
        }
      }
    }

    // 4. ICONIC 3-TIER TELESCOPIC STEPPED CURVED GLASS BARREL-VAULT ATRIUM (rising W -> E to EXACT 36.6m!)
    const vaultTiers = [
      { x0: -40.5, x1: -20.5, ySpring: 9.0, rZ: 17.8, rY: 16.5, ribs: 4 }, // West Hudson River tier -> 25.5m
      { x0: -20.5, x1: 1.5, ySpring: 10.2, rZ: 18.0, rY: 20.8, ribs: 5 },  // Mid stepped tier -> 31.0m
      { x0: 1.5, x1: 24.8, ySpring: 11.2, rZ: 18.2, rY: 25.4, ribs: 5 },   // East grand tier -> 36.6m EXACT!
    ];

    for (let ti = 0; ti < vaultTiers.length; ti++) {
      const vt = vaultTiers[ti];

      // Curved imperfect glass barrel vault via ctx.addCurvedGlassWall rotated cleanly along local X axis!
      const vaultHolder = new THREE.Group();
      vaultHolder.position.set(0, vt.ySpring, navZ);
      vaultHolder.rotation.z = -Math.PI * 0.5;
      wg.add(vaultHolder);
      addCurvedGlassWall(vaultHolder, {
        yBot: vt.x0,
        yTop: vt.x1,
        heightSegs: 6,
        radialSegs: 20,
        rX: vt.rY,
        rZ: vt.rZ,
        thetaStart: Math.PI * 0.5,
        thetaLength: Math.PI,
        mat: wgGlassMat,
        castShadow: false,
      });

      // Crisp white-painted arched structural steel ribs + longitudinal ridge/purlin beams!
      const archSegs = 12;
      for (let r = 0; r <= vt.ribs; r++) {
        const rx = vt.x0 + (r / vt.ribs) * (vt.x1 - vt.x0);
        const isEndRib = r === 0 || r === vt.ribs;
        const ribThick = isEndRib ? 0.66 : 0.42;
        for (let s = 0; s < archSegs; s++) {
          const a0 = (s / archSegs) * Math.PI;
          const a1 = ((s + 1) / archSegs) * Math.PI;
          const p0 = [rx, vt.ySpring + Math.sin(a0) * (vt.rY + 0.16), navZ - Math.cos(a0) * (vt.rZ + 0.16)];
          const p1 = [rx, vt.ySpring + Math.sin(a1) * (vt.rY + 0.16), navZ - Math.cos(a1) * (vt.rZ + 0.16)];
          addRibStrut(wg, p0, p1, ribThick, ribThick * 1.15, wgSteelMat, true, 0xf2f6fa);
        }
      }
      // Longitudinal steel purlins along the curved vault skin
      for (const aDeg of [18, 42, 66, 90, 114, 138, 162]) {
        const rad = (aDeg * Math.PI) / 180;
        const py = vt.ySpring + Math.sin(rad) * (vt.rY + 0.12);
        const pz = navZ - Math.cos(rad) * (vt.rZ + 0.12);
        addRibStrut(wg, [vt.x0, py, pz], [vt.x1, py, pz], 0.30, 0.30, wgSteelMat, false, 0xe8eef4);
      }

      // Stepped vertical glass lunette end-walls (closing West Hudson face, step risers, & East face!)
      const lunGeo = makeSemicircularArchGeo(vt.rZ, 0, 0.16);
      lunGeo.scale(1.0, vt.rY / vt.rZ, 1.0);
      lunGeo.rotateY(Math.PI * 0.5);
      const lunGlass = new THREE.Mesh(lunGeo, wgGlassMat);
      lunGlass.position.set(vt.x0, vt.ySpring, navZ);
      lunGlass.castShadow = false;
      wg.add(lunGlass);

      // Vertical white-steel curtain mullions on the iconic Hudson River West face (`x = -40.5`)!
      if (ti === 0) {
        addBox(wg, 0.24, 9.0, vt.rZ * 2.0, 0.0, wgGlassMat, vt.x0, navZ, 0, false);
        for (let mz = -14; mz <= 14; mz += 3.5) {
          const frac = Math.min(0.98, Math.abs(mz) / vt.rZ);
          const mh = vt.ySpring + Math.sqrt(Math.max(0.02, 1 - frac * frac)) * vt.rY;
          addBox(wg, 0.38, mh, 0.34, 0.0, wgSteelMat, vt.x0 - 0.12, navZ + mz, 0, true, 0xf2f6fa);
        }
        // Horizontal transom rings on the Hudson River arched curtain wall
        for (const hy of [9.0, 15.0, 20.5]) {
          const sinA = Math.min(0.95, Math.max(0, (hy - vt.ySpring) / vt.rY));
          const span = hy <= vt.ySpring ? vt.rZ : vt.rZ * Math.sqrt(1 - sinA * sinA);
          addBox(wg, 0.38, 0.36, span * 2.0, hy, wgSteelMat, vt.x0 - 0.12, navZ, 0, false, 0xf2f6fa);
        }
      }
      // East closing arched glass wall on Tier 3 (`x = +24.8`)
      if (ti === vaultTiers.length - 1) {
        const eastLun = new THREE.Mesh(lunGeo, wgGlassMat);
        eastLun.position.set(vt.x1, vt.ySpring, navZ);
        eastLun.castShadow = false;
        wg.add(eastLun);
        addBox(wg, 0.24, 11.2, vt.rZ * 2.0, 0.0, wgGlassMat, vt.x1, navZ, 0, false);
        for (let mz = -14; mz <= 14; mz += 3.5) {
          const frac = Math.min(0.98, Math.abs(mz) / vt.rZ);
          const mh = vt.ySpring + Math.sqrt(Math.max(0.02, 1 - frac * frac)) * vt.rY;
          addBox(wg, 0.38, mh, 0.34, 0.0, wgSteelMat, vt.x1 + 0.12, navZ + mz, 0, false, 0xf2f6fa);
        }
      }
    }

    // Sleek glazed connector gallery linking Tier 3 smoothly into the East West St Rotunda (strictly inside DoITT!)
    addBox(wg, 13.0, 16.5, 22.0, 0.0, wgGlassMat, 31.0, -7.6, 0, false);
    addParapetRim(wg, 13.2, 22.2, 16.3, 0.75, 0.45, wgSteelMat, 31.0, -7.6, 0xf0f5fa);

    // 5. Eastern Curved Glass Entrance Rotunda Pavilion facing West St / WTC (strictly inside X:[35..55.5], Z:[-18..+2])
    const rotX = 45.2;
    const rotZ = -8.2;
    const rotR = 9.8;
    addCurvedGlassWall(wg, {
      yBot: 0.0,
      yTop: 18.2,
      heightSegs: 4,
      radialSegs: 20,
      rX: rotR,
      rZ: rotR,
      cx: rotX,
      cz: rotZ,
      mat: wgGlassMat,
      castShadow: false,
    });
    // Crisp white-steel rotunda mullions & domed skylight ribs
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const mx = rotX + Math.cos(a) * (rotR + 0.12);
      const mz = rotZ + Math.sin(a) * (rotR + 0.12);
      addBox(wg, 0.36, 18.4, 0.36, 0.0, wgSteelMat, mx, mz, a, true, 0xf0f5fa);
      addRibStrut(wg, [mx, 18.2, mz], [rotX, 22.2, rotZ], 0.36, 0.36, wgSteelMat, true, 0xf0f5fa);
    }
    const rotCap = new THREE.Mesh(
      new THREE.SphereGeometry(rotR, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      wgGlassMat
    );
    rotCap.scale.set(1.0, 4.0 / rotR, 1.0);
    rotCap.position.set(rotX, 18.2, rotZ);
    rotCap.castShadow = false;
    wg.add(rotCap);

    // 6. Hudson River Waterfront (-X) & West Street (+X) Grand Glass Entrance Portals
    addGrandRevolvingPortal(wg, -40.5, navZ, -Math.PI * 0.5, 15.6, 9.0, {
      frameMat: wgSteelMat,
      frameTint: 0xecf2f8,
      surroundMat: pelliGraniteMat,
      surroundTint: 0xd4c0a8,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.1,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(wg, rotX + rotR - 0.3, rotZ, Math.PI * 0.5, 11.4, 8.6, {
      frameMat: wgSteelMat,
      frameTint: 0xecf2f8,
      surroundMat: wgSteelMat,
      surroundTint: 0xd8e2ec,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 5c. LIBERTY STREET PEDESTRIAN SKYBRIDGE (Exact 11.3m, BIN 1795028)
  //     Elevated Brookfield Place glass-and-steel enclosed skybridge spanning
  //     32.8m across Liberty St connecting 225 Liberty & 200 Liberty!
  //     Budget: 2 DC (wgGlassMat + wgSteelMat)
  // =========================================================================
  {
    const bridge = placeAt(40.71139, -74.015332, -0.424589);
    bridge.name = "Brookfield_Liberty_Skybridge";
    bridge.userData = { heroBin: 1795028, heroName: "Liberty Street Pedestrian Skybridge" };

    // Twin street-side end abutment piers tucked strictly at ends (z = ±14.8m) keeping roadway clear underneath!
    for (const sz of [-14.8, 14.8]) {
      addFoundationApron(bridge, 7.2, 2.0, 0, sz);
      addBox(bridge, 7.0, 10.8, 1.6, 0.0, wgSteelMat, 0, sz, 0, true, 0x7e8a96);
    }

    // Elevated structural steel deck girder (y = 5.6m..6.5m, 5.6m roadway clearance!)
    addBox(bridge, 7.3, 0.9, 31.4, 5.6, wgSteelMat, 0, 0, 0, true, 0xd8e2ec);
    addTintedBox(bridge, 6.0, 0.16, 29.8, 10.1, sharedWarmLobbyMat, 0, 0, null, false);

    // Panoramic curved/ribbed imperfect glass curtain walls along East & West spans
    addBox(bridge, 0.22, 3.9, 30.2, 6.5, wgGlassMat, 3.55, 0, 0, false);
    addBox(bridge, 0.22, 3.9, 30.2, 6.5, wgGlassMat, -3.55, 0, 0, false);

    // Shallow vaulted skylight roof reaching EXACT 11.3m!
    const roofHolder = new THREE.Group();
    roofHolder.position.set(0, 10.3, 0);
    roofHolder.rotation.x = Math.PI * 0.5;
    bridge.add(roofHolder);
    addCurvedGlassWall(roofHolder, {
      yBot: -15.4,
      yTop: 15.4,
      heightSegs: 4,
      radialSegs: 10,
      rX: 3.6,
      rZ: 1.0,
      thetaStart: 0,
      thetaLength: Math.PI,
      mat: wgGlassMat,
      castShadow: false,
    });

    // Crisp white-steel vertical portal ribs & truss chords along the 31.4m span
    addBox(bridge, 7.35, 0.36, 31.4, 10.2, wgSteelMat, 0, 0, 0, true, 0xe8eff6);
    for (let bz = -13.6; bz <= 13.6; bz += 3.4) {
      addBox(bridge, 0.34, 4.1, 0.30, 6.4, wgSteelMat, 3.58, bz, 0, true, 0xeef4fa);
      addBox(bridge, 0.34, 4.1, 0.30, 6.4, wgSteelMat, -3.58, bz, 0, true, 0xeef4fa);
      addRibStrut(bridge, [-3.58, 10.4, bz], [0, 11.3, bz], 0.25, 0.25, wgSteelMat, false, 0xeef4fa);
      addRibStrut(bridge, [3.58, 10.4, bz], [0, 11.3, bz], 0.25, 0.25, wgSteelMat, false, 0xeef4fa);
    }
  }

  // =========================================================================
  // 6a. BROOKFIELD PLACE / 250 VESEY STREET (4 WFC — Exact 152.4m, BIN 1000060)
  //     César Pelli (1986): Warm granite & glass waterfront setback tower
  //     topped by its unmistakable STEPPED GREEN-COPPER ZIGGURAT PYRAMID!
  //     Budget: 3 DC (pelliFacadeMat + pelliGraniteMat + pelliCopperMat)
  // =========================================================================
  {
    const b250v = placeAt(40.714001, -74.015845, -0.516847);
    b250v.name = "Brookfield_250_Vesey_4WFC";
    b250v.userData = { heroBin: 1000060, heroName: "250 Vesey Street (4 WFC)" };

    // Exact DoITT notched podium footprint (strictly within X:[-55.54..61.10], Z:[-44.79..41.92], zero 200 Vesey touch!)
    const podium250 = [
      [-53.6, -43.4],
      [15.0, -42.8],
      [23.8, -29.4],
      [48.2, -28.8],
      [54.2, -18.8],
      [54.6, 37.6],
      [-54.0, 38.4],
    ];

    // 1. Flush dark-granite foundation apron (-2.4m..+0.06m)
    addFoundationShapeApron(b250v, podium250, 0.18);

    // 2. Waterfront gallery & Vesey St podium (0 -> 24m full footprint; 24 -> 40m notched West tower base)
    addPolyExtrude(b250v, podium250, 0.0, 24.0, pelliFacadeMat, true);
    addPolyBelt(b250v, podium250, 24.0, 1.45, 1.15, pelliGraniteMat, 0xd8c4ad, true);

    const cx = -18.0;
    const cz = 0.0;
    const midPodium250 = [
      [-52.6, -42.4],
      [14.5, -42.0],
      [22.8, -29.2],
      [23.2, 37.8],
      [-53.0, 38.0],
    ];
    addPolyExtrude(b250v, midPodium250, 24.0, 16.0, pelliFacadeMat, true);
    addPolyBelt(b250v, midPodium250, 40.0, 1.5, 1.15, pelliGraniteMat, 0xd8c4ad, true);

    // 3. Rhythmic Pelli stepped main tower shaft centered at (-18.0, 0.0) (40m -> 136m)
    addPelliTowerShaft(b250v, cx, cz, 62.0, 54.0, 46.2, 40.0, 100.0, 124.0, 136.0);

    // 4. UNMISTAKABLE STEPPED GREEN-COPPER ZIGGURAT PYRAMID (136.0m -> 152.4m EXACT!)
    const zigSteps = [
      { y0: 136.0, y1: 140.1, hBot: 21.8, hTop: 20.6 },
      { y0: 140.1, y1: 144.2, hBot: 18.6, hTop: 17.4 },
      { y0: 144.2, y1: 148.3, hBot: 15.2, hTop: 14.0 },
      { y0: 148.3, y1: 152.4, hBot: 11.6, hTop: 10.4 },
    ];
    for (let i = 0; i < zigSteps.length; i++) {
      const zt = zigSteps[i];
      const botR = squareRing(cx, cz, zt.hBot, zt.hBot, zt.y0);
      const topR = squareRing(cx, cz, zt.hTop, zt.hTop, zt.y1);
      addLoftedPrism(b250v, botR, topR, pelliCopperMat, true, i % 2 === 0 ? 0x5da791 : 0x529b85, true);
      // Crisp horizontal copper shadow drip cornice on every ziggurat terrace step!
      addParapetRim(
        b250v,
        zt.hTop * 2 + 0.5,
        zt.hTop * 2 + 0.5,
        zt.y1 - 0.35,
        0.48,
        0.55,
        pelliCopperMat,
        cx,
        cz,
        0x458672
      );
    }

    // 5. Vesey Plaza (+Z), North End Ave (-Z) & Hudson River Waterfront (-X) Grand Arched Stone Portals
    addPelliArchedPortal(b250v, 22.0, 38.6, 0.0, 15.2, 4.9, pelliGraniteMat, 4.7);
    addPelliArchedPortal(b250v, -18.0, -43.3, Math.PI, 14.0, 4.6, pelliGraniteMat, 4.5);
    addPelliArchedPortal(b250v, -53.9, 0.0, -Math.PI * 0.5, 14.4, 4.7, pelliGraniteMat, 4.6);
  }

  // =========================================================================
  // 6b. BROOKFIELD PLACE / 200 LIBERTY STREET (1 WFC — Exact 175.9m, BIN 1000057)
  //     César Pelli (1986): Warm granite & glass setback tower crowned by its
  //     unmistakable TRUNCATED STEPPED GREEN-COPPER PYRAMID + North Gatehouse Dome!
  //     Budget: 3 DC (pelliFacadeMat + pelliGraniteMat + pelliCopperMat)
  // =========================================================================
  {
    const b200l = placeAt(40.710603, -74.015594, -0.290269);
    b200l.name = "Brookfield_200_Liberty_1WFC";
    b200l.userData = { heroBin: 1000057, heroName: "200 Liberty Street (1 WFC)" };

    const cx = 1.8;
    const cz = 6.2;

    // 1. Flush dark-granite foundation aprons (-2.4m..+0.06m) strictly within DoITT footprint
    addFoundationApron(b200l, 59.0, 59.0, 2.0, 5.0);
    addFoundationApron(b200l, 42.0, 22.0, 2.5, 46.5); // South Battery Park waterfront bay
    addFoundationApron(b200l, 36.0, 17.0, 1.0, -33.5); // North connector gallery to Gatehouse

    // 2. Podium base blocks (0 -> 40m main, 0 -> 20m South waterfront loggia, 0 -> 38m North gallery)
    addBox(b200l, 59.0, 40.0, 59.0, 0.0, pelliFacadeMat, 2.0, 5.0);
    addParapetRim(b200l, 59.6, 59.6, 39.6, 1.6, 1.15, pelliGraniteMat, 2.0, 5.0, 0xd8c4ad);

    addBox(b200l, 42.0, 20.0, 22.0, 0.0, pelliFacadeMat, 2.5, 46.5);
    addParapetRim(b200l, 42.6, 22.6, 19.6, 1.4, 1.05, pelliGraniteMat, 2.5, 46.5, 0xd8c4ad);

    addBox(b200l, 36.0, 38.0, 17.0, 0.0, pelliFacadeMat, 1.0, -33.5);
    addParapetRim(b200l, 36.6, 17.4, 37.6, 1.5, 1.05, pelliGraniteMat, 1.0, -33.5, 0xd8c4ad);

    // 3. Rhythmic stepped Pelli tower shaft centered at (+1.8, +6.2) (40m -> 161.4m)
    addPelliTowerShaft(b200l, cx, cz, 54.4, 45.8, 38.6, 40.0, 100.0, 147.0, 161.4);

    // 4. UNMISTAKABLE TRUNCATED STEPPED GREEN-COPPER PYRAMID ROOF (161.4m -> 175.9m EXACT!)
    //    Stage A: Stepped copper collar skirt (161.4m -> 164.6m)
    const truncBot1 = squareRing(cx, cz, 17.8, 17.8, 161.4);
    const truncTop1 = squareRing(cx, cz, 16.6, 16.6, 164.6);
    addLoftedPrism(b200l, truncBot1, truncTop1, pelliCopperMat, true, 0x529b85, true);

    //    Stage B: Bold 4-sided sloped truncated verdigris copper pyramid (164.6m -> 175.9m EXACT!)
    const truncBot2 = squareRing(cx, cz, 16.2, 16.2, 164.6);
    const truncTop2 = squareRing(cx, cz, 8.4, 8.4, 175.9);
    addLoftedPrism(b200l, truncBot2, truncTop2, pelliCopperMat, true, 0x5ea892, true);

    //    Standing-seam copper hip ribs + crisp flat truncated deck coping rim at 175.9m
    for (let i = 0; i < 4; i++) {
      addRibStrut(b200l, truncBot2[i], truncTop2[i], 0.65, 0.65, pelliCopperMat, true, 0x458672);
      const j = (i + 1) % 4;
      const bMid = [(truncBot2[i][0] + truncBot2[j][0]) * 0.5, 164.6, (truncBot2[i][2] + truncBot2[j][2]) * 0.5];
      const tMid = [(truncTop2[i][0] + truncTop2[j][0]) * 0.5, 175.9, (truncTop2[i][2] + truncTop2[j][2]) * 0.5];
      addRibStrut(b200l, bMid, tMid, 0.42, 0.42, pelliCopperMat, false, 0x4b8f7a);
    }
    addParapetRim(b200l, 17.0, 17.0, 175.1, 0.8, 0.72, pelliCopperMat, cx, cz, 0x458672);

    // 5. Matching South Octagonal Domed Gatehouse Pavilion (framing Liberty St symmetrically, cx=-8.5, cz=-53.8!)
    addPelliDomedGatehouse(b200l, -8.5, -53.8, 13.6, 0.0, 40.0, 50.2);

    // 6. West Street (+X) & Hudson River Waterfront (-X) Grand Arched Stone Portals
    addPelliArchedPortal(b200l, 31.4, 6.2, Math.PI * 0.5, 14.8, 4.9, pelliGraniteMat, 4.7);
    addPelliArchedPortal(b200l, -27.4, 6.2, -Math.PI * 0.5, 14.4, 4.7, pelliGraniteMat, 4.6);
  }
}
