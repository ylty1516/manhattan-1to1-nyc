import * as THREE from "three";

/**
 * District 3 — Civic Center & Tribeca Downtown Architectural Landmarks (6 World-Famous Icons)
 * ===========================================================================================
 * Pure-code 1:1 metric procedural architecture plugged into `buildHeroLandmarks(sampleTerrain, [buildCivicTribecaDowntown])`.
 *
 * Verified DoITT BINs & footprints from `data_raw/new_landmarks_verified.json` (district === 3):
 *   1. `spruce8`          — 8 Spruce Street / "New York by Gehry" (BIN 1087485, 265.2m)
 *   2. `leonard56`        — 56 Leonard Street / "Jenga Tower" (BIN 1088646, 250.2m)
 *   3. `park_place30`     — 30 Park Place / Four Seasons Downtown (BIN 1089428, 282.2m)
 *   4. `greenwich125`     — 125 Greenwich Street (BIN 1090832, 278.0m)
 *   5. `municipal_bldg`   — Manhattan Municipal Building (BIN 1001394, extraBin 1089759, 176.8m)
 *   6. `thomas33_cityhall` — BOTH exact verified subBuildings:
 *      6A. `thomas33`     — 33 Thomas Street / AT&T Long Lines (BIN 1085517, 167.5m)
 *      6B. `nyc_city_hall` — New York City Hall (BIN 1079147, 36.6m)
 *
 * Performance & Quality Guarantees:
 *   - <= 4 draw calls per landmark (~26 DC total across all 7 structures, well under <= 30 DC)
 *   - 0 extra shader programs (uses the 3 shared `landmarkKit.js` customProgramCacheKey factories)
 *   - +0.44m exact Manhattan sidewalk grounding via `ctx.placeAt`, -2.4m..-3.4m sub-foundation aprons
 *   - 100% strictly inside verified DoITT footprints (zero neighbor/road clipping)
 */
export function buildCivicTribecaDowntown(ctx) {
  const {
    placeAt,
    sampleLocalGroundY,
    addBox,
    addTintedBox,
    addCyl,
    addPolyExtrude,
    addLoftedPrism,
    addParapetRim,
    addRibStrut,
    makeSemicircularArchGeo,
    addFoundationApron,
    addFoundationShapeApron,
    addGrandRevolvingPortal,
    addClassicalMonumentSteps,
    addCurvedGlassWall,
    makeFacadeTexture,
    makeFacadePbrMap,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
    sharedWarmLobbyMat,
    sharedPortalGlassMat,
    mats,
    nightEmissives,
  } = ctx;

  /**
   * Clean mitered 2D outward polygon outset in local (x, z) meters.
   * Prevents coplanar z-fighting when wrapping stringcourses/cornices around polygonal shafts.
   */
  function outsetPolygon(pts, offset) {
    const n = pts.length;
    if (n < 3 || Math.abs(offset) < 1e-6) return pts.map((p) => [p[0], p[1]]);
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    const sign = area2 >= 0 ? 1 : -1;
    const edgeNrm = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      edgeNrm.push([(sign * dz) / len, (-sign * dx) / len]);
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const n0 = edgeNrm[(i - 1 + n) % n];
      const n1 = edgeNrm[i];
      let bx = n0[0] + n1[0];
      let bz = n0[1] + n1[1];
      const bl = Math.hypot(bx, bz);
      if (bl < 1e-5) {
        out.push([pts[i][0] + n1[0] * offset, pts[i][1] + n1[1] * offset]);
      } else {
        bx /= bl;
        bz /= bl;
        const denom = Math.max(0.55, bx * n1[0] + bz * n1[1]);
        const scale = Math.min(1.85, 1.0 / denom);
        out.push([pts[i][0] + bx * offset * scale, pts[i][1] + bz * offset * scale]);
      }
    }
    return out;
  }

  // =========================================================================
  // 1. 8 SPRUCE STREET — "NEW YORK BY GEHRY" (BIN 1087485, 265.2m)
  //    Frank Gehry's undulating rippling stainless-steel folded wave tower
  //    rising above a warm red-brick 5-story school podium (flat South face!)
  // =========================================================================
  {
    const ROT = 0.663171; // +38.0 deg: -X = SW (Beekman St / Flat South face), +X = NE (Spruce St), -Z = NW (Park Row), +Z = SE (William St)
    const spruce = placeAt(40.710907, -74.005612, ROT);
    spruce.name = "Eight_Spruce_Street";
    spruce.userData = {
      heroBin: 1087485,
      heroName: "8 Spruce Street (New York by Gehry)",
    };

    // Material 1 (DC 1): Brushed Nirosta stainless-steel trim, terrace parapets, setbacks & mullions
    const steelTrimMat = createPatinaMetalMaterial({
      color: 0xe6edf4,
      roughness: 0.21,
      metalness: 0.86,
      patina: 0.0,
      envMapIntensity: 1.48,
      seed: 31.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Undulating Pleated Brushed Nirosta Stainless-Steel + Recessed Glass Bay Bands
    const gehryTex = makeFacadeTexture({
      bg: "#e6eef6",
      win: "#365672",
      winDeep: "#182c3f",
      mullion: "#f4f8fc",
      sill: "#d0dce8",
      spandrelTint: "#dde7f0",
      cols: 10,
      rows: 16,
      winW: 0.56,
      winH: 0.44,
      horizontalBands: true,
      glassVariance: 1.05,
      rainStreaks: 0.18,
      seedOffset: 301,
    });
    const gehryEm = makeFacadeTexture({
      lit: "#ffe6b8",
      cols: 10,
      rows: 16,
      winW: 0.56,
      winH: 0.44,
      isEmissive: true,
      seedOffset: 301,
    });
    const gehryPbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winW: 0.56,
      winH: 0.44,
      matRough: 0.16,
      matMetal: 0.92,
      winRough: 0.06,
      winMetal: 0.70,
    });
    const gehryWaveMat = createImperfectGlassMaterial({
      color: 0xf8fbff,
      map: gehryTex,
      roughnessMap: gehryPbr,
      metalnessMap: gehryPbr,
      emissive: 0xffe4b2,
      emissiveMap: gehryEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.88,
      paneW: 22 / 10,
      paneH: 48 / 16,
      rollerWave: 1.12,
      iridescence: 0.40,
      metricTile: [22, 48],
      roofMat: steelTrimMat,
      nightEmissives,
      baseIntensity: 0.98,
      seed: 31.2,
    });

    // Material 3 (DC 3): Warm 5-Story Red-Brick Podium (PS 397 Spruce Street School)
    const brickTex = makeFacadeTexture({
      bg: "#9d4e3d",
      win: "#283a4c",
      winDeep: "#162230",
      mullion: "#d9cfc2",
      sill: "#e4d8c8",
      cols: 10,
      rows: 8,
      winW: 0.60,
      winH: 0.64,
      horizontalBands: true,
      rainStreaks: 0.55,
      seedOffset: 302,
    });
    const brickEm = makeFacadeTexture({
      lit: "#ffdf9e",
      cols: 10,
      rows: 8,
      winW: 0.60,
      winH: 0.64,
      isEmissive: true,
      seedOffset: 302,
    });
    const brickPodiumMat = createWeatheredStoneMaterial({
      color: 0xf7eee8,
      map: brickTex,
      emissive: 0xffd894,
      emissiveMap: brickEm,
      roughness: 0.83,
      metalness: 0.04,
      weathering: 0.68,
      blockW: 0.46,
      blockH: 0.22,
      metricTile: [24, 24],
      roofMat: steelTrimMat,
      nightEmissives,
      baseIntensity: 0.85,
      seed: 31.3,
      vertexColors: true,
    });

    // Material 4 (DC 4): Soft silver-warm crown beacon wash
    const spruceCrownGlowMat = mats.warmCrownGlow;

    // Exact verified DoITT footprint polygon (inset ~0.4m for zero neighbor/road clipping)
    const podiumPts = [
      [-19.5, 32.1],
      [-25.15, 33.2],
      [-25.8, -25.55],
      [-21.35, -25.6],
      [-21.35, -26.85],
      [28.15, -25.55],
      [28.65, 17.75],
    ];
    addFoundationShapeApron(spruce, podiumPts, 0.22, 0, 0, -2.6, 0.06);

    // 5-story warm red-brick school podium (y = -0.2..22.50m) + non-overlapping outset cornice cap
    addPolyExtrude(spruce, podiumPts, -0.2, 22.7, brickPodiumMat, true);
    // Outset (+0.26m) cornice cap starting cleanly at y = 22.50m -> ZERO coplanar z-fighting!
    addPolyExtrude(spruce, outsetPolygon(podiumPts, 0.26), 22.5, 0.95, steelTrimMat, true, 0xc9b8a6);
    // Landscaped podium roof plinth inset cleanly above cornice
    addBox(spruce, 44.0, 1.0, 42.0, 23.45, steelTrimMat, -1.5, -2.5, 0, true, 0xb8c2cc);

    // Helper: High-relief Gehry pleated Nirosta stainless-steel drapery wave offset!
    // Delivers dramatic 2.0-2.5m peak-to-trough specular stainless-steel ripples readable even head-on,
    // strictly proud (+0.18m..+2.65m) of the solid backing core and tapering cleanly to 0 at edges!
    const makeGehryWaveFn = (peakDepth, freqU, freqV, phase, taperStart, taperEnd) => (t, u) => {
      let edgeEnv = 1.0;
      if (taperStart) edgeEnv *= Math.min(1.0, u / 0.11);
      if (taperEnd) edgeEnv *= Math.min(1.0, (1.0 - u) / 0.11);
      // Smooth hermite edge ramp so pleats die cleanly into corners without sharp kinks
      edgeEnv = edgeEnv * edgeEnv * (3.0 - 2.0 * edgeEnv);
      const vertEnv = 0.55 + 0.45 * Math.sin(Math.min(1.0, Math.max(0.0, t)) * Math.PI * 0.92 + 0.12);
      // Organic twisted-silk vertical phase warp makes folds billow & pinch like Frank Gehry's real tower
      const twist = Math.sin(t * Math.PI * 2.0 * freqV + phase) * 1.45 + t * Math.PI * 1.35;
      const arg = u * Math.PI * 2.0 * freqU + twist + phase;
      // Primary deep pleated billow + crisp pinched-ridge second harmonic for ±32° normal swing & head-on contrast!
      const primary = 0.5 + 0.5 * Math.sin(arg);
      const pleatCrest = Math.pow(Math.max(0.0, primary), 1.35);
      const secondary = 0.5 + 0.5 * Math.cos(u * Math.PI * 2.0 * (freqU * 1.65) - t * Math.PI * 2.0 * (freqV * 0.85) + phase * 1.9);
      const relief = pleatCrest * 0.78 + secondary * 0.22;
      return 0.18 + relief * peakDepth * edgeEnv * vertEnv;
    };

    // Helper: Build one stepped Gehry tower tier with authentic flat South (-X / Beekman) face
    // and bold high-relief undulating pleated stainless-steel wave walls on North (+X), East (+Z), and West (-Z)!
    const addGehryTier = ({
      xMin, xMax, zMin, zMax, yBot, yTop,
      peakDepth, freqU, freqV, phase, hSegs, rSegs,
    }) => {
      const w = xMax - xMin;
      const d = zMax - zMin;
      const cx = (xMin + xMax) * 0.5;
      const cz = (zMin + zMax) * 0.5;
      const h = yTop - yBot;

      // Solid watertight structural core (flat South -X face exposed authentically!)
      addBox(spruce, w, h, d, yBot, gehryWaveMat, cx, cz);

      // Subtle architectural steel setback terrace railing cleanly above yTop (zero coplanar overlap!)
      addParapetRim(spruce, w + 0.4, d + 0.4, yTop, 1.25, 0.75, steelTrimMat, cx, cz);

      // 1) North / Spruce St (+X) undulating pleated stainless-steel facade
      addCurvedGlassWall(spruce, {
        yBot,
        yTop,
        heightSegs: hSegs,
        radialSegs: rSegs,
        width: d,
        zOffsetFn: makeGehryWaveFn(peakDepth, freqU, freqV, phase, true, true),
        x: xMax - 0.04,
        z: cz,
        rotY: Math.PI * 0.5,
        mat: gehryWaveMat,
      });

      // 2) East / William St (+Z) undulating pleated stainless-steel facade (dramatic head-on SE readability!)
      addCurvedGlassWall(spruce, {
        yBot,
        yTop,
        heightSegs: hSegs,
        radialSegs: rSegs,
        width: w,
        zOffsetFn: makeGehryWaveFn(peakDepth * 0.96, freqU * 1.05, freqV * 0.95, phase + 1.3, true, true),
        x: cx,
        z: zMax - 0.04,
        rotY: 0,
        mat: gehryWaveMat,
      });

      // 3) West / Park Row (-Z) undulating pleated stainless-steel facade
      addCurvedGlassWall(spruce, {
        yBot,
        yTop,
        heightSegs: hSegs,
        radialSegs: rSegs,
        width: w,
        zOffsetFn: makeGehryWaveFn(peakDepth * 0.96, freqU * 1.08, freqV * 1.05, phase + 2.7, true, true),
        x: cx,
        z: zMin + 0.04,
        rotY: Math.PI,
        mat: gehryWaveMat,
      });

      // Flat South / Beekman St (-X) authentic vertical brushed-steel structural pilasters
      const finCount = Math.max(3, Math.round(d / 6.8));
      for (let i = 0; i <= finCount; i++) {
        const fz = zMin + (i / finCount) * d;
        addBox(spruce, 0.32, h, 0.38, yBot, steelTrimMat, xMin - 0.16, fz, 0, false, 0xd4dde6);
      }
    };

    // Tier 1: Lower Rippling Shaft (floors 6–39, y = 23.45 -> 142.0m), all strictly inside DoITT polygon
    addGehryTier({
      xMin: -21.0, xMax: 16.5, zMin: -20.8, zMax: 12.8,
      yBot: 23.45, yTop: 142.0,
      peakDepth: 2.38, freqU: 3.1, freqV: 1.4, phase: 0.4,
      hSegs: 22, rSegs: 36,
    });

    // Tier 2: Mid Setback Shaft (floors 40–57, y = 142.0 -> 204.0m) — flat South face (-21.0) rises flush!
    addGehryTier({
      xMin: -21.0, xMax: 9.8, zMin: -17.2, zMax: 9.6,
      yBot: 142.0, yTop: 204.0,
      peakDepth: 2.15, freqU: 2.75, freqV: 1.15, phase: 1.85,
      hSegs: 16, rSegs: 30,
    });

    // Tier 3: Upper Penthouse Shaft (floors 58–73, y = 204.0 -> 252.0m) — flush flat South face (-21.0)
    addGehryTier({
      xMin: -21.0, xMax: 3.4, zMin: -14.0, zMax: 6.8,
      yBot: 204.0, yTop: 252.0,
      peakDepth: 1.85, freqU: 2.4, freqV: 0.95, phase: 3.1,
      hSegs: 12, rSegs: 26,
    });

    // Sculpted Undulating Crown Parapet & Mechanical Penthouse Crest reaching EXACT 265.2m!
    const crownCx = -9.6;
    const crownCz = -3.6;
    addBox(spruce, 19.6, 11.2, 16.4, 252.0, gehryWaveMat, crownCx, crownCz);
    addParapetRim(spruce, 20.0, 16.8, 263.2, 2.0, 0.85, steelTrimMat, crownCx, crownCz);
    // Luminous folded stainless-steel crown wash ribbon around upper mechanical penthouse
    addBox(spruce, 20.2, 1.45, 17.0, 260.4, spruceCrownGlowMat, crownCx, crownCz, 0, false);
    // Sculpted billowing crown crest screens on North (+X), East (+Z), and West (-Z) faces!
    addCurvedGlassWall(spruce, {
      yBot: 252.0,
      yTop: 265.2,
      heightSegs: 5,
      radialSegs: 20,
      width: 16.4,
      zOffsetFn: makeGehryWaveFn(1.25, 2.1, 0.45, 4.2, true, true),
      x: crownCx + 9.8,
      z: crownCz,
      rotY: Math.PI * 0.5,
      mat: steelTrimMat,
    });
    addCurvedGlassWall(spruce, {
      yBot: 252.0,
      yTop: 265.2,
      heightSegs: 5,
      radialSegs: 20,
      width: 19.6,
      zOffsetFn: makeGehryWaveFn(1.15, 2.2, 0.45, 5.1, true, true),
      x: crownCx,
      z: crownCz + 8.2,
      rotY: 0,
      mat: steelTrimMat,
    });
    addCurvedGlassWall(spruce, {
      yBot: 252.0,
      yTop: 265.2,
      heightSegs: 5,
      radialSegs: 20,
      width: 19.6,
      zOffsetFn: makeGehryWaveFn(1.15, 2.2, 0.45, 2.4, true, true),
      x: crownCx,
      z: crownCz - 8.2,
      rotY: Math.PI,
      mat: steelTrimMat,
    });

    // Beekman Street (-X) Grand Glass Entrance + Spruce Street (+X) Secondary Plaza Portal
    addGrandRevolvingPortal(spruce, -25.6, 2.5, -Math.PI * 0.5, 13.0, 9.2, {
      frameMat: steelTrimMat,
      surroundMat: brickPodiumMat,
      accentMat: steelTrimMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(spruce, 28.4, -4.5, Math.PI * 0.5, 10.6, 8.0, {
      frameMat: steelTrimMat,
      surroundMat: brickPodiumMat,
      accentMat: steelTrimMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.5,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 2. 56 LEONARD STREET — "JENGA TOWER" (BIN 1088646, 250.2m)
  //    Herzog & de Meuron's iconic Tribeca cantilevered stacked glass boxes
  //    with dramatic overhanging concrete terraces & top-15 penthouse cantilevers
  // =========================================================================
  {
    const ROT = -0.541689; // -31.04 deg: -Z = NNE (Leonard St), +X = ESE (Church St), +Z = SSW (Worth St), -X = WNW
    const leonard = placeAt(40.717657, -74.0063, ROT);
    leonard.name = "Fifty_Six_Leonard_Street";
    leonard.userData = {
      heroBin: 1088646,
      heroName: "56 Leonard Street (Jenga Tower)",
    };

    // Material 1 (DC 1): Architectural Exposed Concrete (light base so tintColor yields BOTH charcoal podium & pale balcony slabs!)
    const jengaConcreteMat = createWeatheredStoneMaterial({
      color: 0xeae8e3,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.50,
      blockW: 2.4,
      blockH: 0.85,
      seed: 32.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Ultra-Clear Imperfect Jenga Floor-to-Ceiling Curtain-Wall Glass
    const jengaTex = makeFacadeTexture({
      bg: "#dce8f2",
      win: "#5b86a8",
      winDeep: "#2c4c68",
      mullion: "#eef4f8",
      sill: "#d4dce2",
      spandrelTint: "#cfd6dc",
      cols: 10,
      rows: 16,
      winW: 0.88,
      winH: 0.82,
      horizontalRibbon: true,
      glassVariance: 1.05,
      rainStreaks: 0.16,
      seedOffset: 303,
    });
    const jengaEm = makeFacadeTexture({
      lit: "#ffebb8",
      cols: 10,
      rows: 16,
      winW: 0.88,
      winH: 0.82,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 303,
    });
    const jengaPbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winW: 0.88,
      winH: 0.82,
      horizontalRibbon: true,
      matRough: 0.34,
      matMetal: 0.58,
      winRough: 0.06,
      winMetal: 0.66,
    });
    const jengaGlassMat = createImperfectGlassMaterial({
      color: 0xe6f2fc,
      map: jengaTex,
      roughnessMap: jengaPbr,
      metalnessMap: jengaPbr,
      emissive: 0xffe9ba,
      emissiveMap: jengaEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.82,
      paneW: 24 / 10,
      paneH: 48 / 16,
      rollerWave: 1.08,
      iridescence: 0.44,
      metricTile: [24, 48],
      roofMat: jengaConcreteMat,
      nightEmissives,
      baseIntensity: 1.05,
      seed: 32.2,
    });

    // Material 3 (DC 3): Brushed Mirror/Dark Steel (mullions, cantilevered soffit trims, Kapoor mirror bean!)
    const jengaSteelMat = createPatinaMetalMaterial({
      color: 0xeef4fa,
      roughness: 0.14,
      metalness: 0.90,
      patina: 0.0,
      envMapIntensity: 1.65,
      seed: 32.3,
      vertexColors: true,
    });

    // Material 4 (DC 4): Warm cantilevered penthouse terrace & soffit glow
    const jengaGlowMat = mats.warmCrownGlow;

    const DARK_CONC = 0x454a52;
    const MID_CONC = 0x868b92;
    const PALE_SLAB = 0xdad8d2;
    const DARK_MULLION = 0x3b424c;

    // Exact verified DoITT footprint polygon (trimmed cleanly at X=-15.3 to avoid DoITT overlap with adjacent BIN 1001967!)
    const leonardPts = [
      [6.6, 12.1],
      [6.6, 16.2],
      [-7.4, 16.2],
      [-7.4, 12.4],
      [-15.3, 12.4],
      [-15.3, -16.15],
      [22.25, -16.35],
      [22.4, 12.1],
    ];
    addFoundationShapeApron(leonard, leonardPts, 0.16, 0, 0, -2.4, 0.06);

    // 1. Crisp Structural Dark-Concrete Base Podium (y = 0..38m, 9 stories) strictly inside verified DoITT lot!
    // Unobstructed main podium core centered at (+3.4, -2.0) leaving the iconic Leonard & Church corner overhang!
    addPolyExtrude(leonard, leonardPts, -0.2, 10.6, jengaConcreteMat, true, DARK_CONC);
    // Stepped cantilevered upper podium concrete & glass tiers strictly inside X in [-15.2..+22.1], Z in [-16.1..+12.0]
    addBox(leonard, 36.2, 9.2, 26.8, 10.4, jengaConcreteMat, 3.5, -2.1, 0, true, DARK_CONC);
    addBox(leonard, 34.4, 8.6, 25.4, 10.7, jengaGlassMat, 3.5, -2.1);
    addBox(leonard, 33.6, 9.6, 24.4, 19.6, jengaConcreteMat, 2.2, -1.8, 0, true, MID_CONC);
    addBox(leonard, 31.8, 9.0, 23.0, 19.9, jengaGlassMat, 2.2, -1.8);
    addBox(leonard, 30.8, 8.8, 22.8, 29.2, jengaConcreteMat, 4.0, -2.4, 0, true, DARK_CONC);
    addBox(leonard, 29.2, 8.2, 21.4, 29.5, jengaGlassMat, 4.0, -2.4);

    // Iconic Anish Kapoor mirror-chrome "Mini Bean" sculpture tucked cleanly beneath the Leonard & Church corner!
    const bean = new THREE.Mesh(new THREE.SphereGeometry(2.55, 20, 14), jengaSteelMat);
    bean.scale.set(1.42, 0.90, 0.86);
    bean.position.set(16.2, 2.35, -13.2);
    bean.castShadow = true;
    leonard.add(bean);

    // Helper: Add one signature Jenga cantilevered glass-and-concrete stacked block
    // with exposed pale-concrete slab overhang, slim terrace glass parapet, and optional warm soffit wash!
    const addJengaBlock = (yBot, yTop, w, d, cx, cz, slabPadX = 1.2, slabPadZ = 1.1, glowSoffit = false) => {
      const h = yTop - yBot;
      // Glass residential block core
      addBox(leonard, w, h, d, yBot, jengaGlassMat, cx, cz);
      // Exposed cantilevered pale-concrete floor slab beneath & crown slab atop
      const sw = w + slabPadX * 2;
      const sd = d + slabPadZ * 2;
      addBox(leonard, sw, 0.68, sd, yBot - 0.12, jengaConcreteMat, cx, cz, 0, true, PALE_SLAB);
      addBox(leonard, sw, 0.62, sd, yTop - 0.56, jengaConcreteMat, cx, cz, 0, true, PALE_SLAB);
      // Crisp balcony terrace glass/steel safety balustrade rim around cantilevered deck
      addParapetRim(leonard, sw - 0.2, sd - 0.2, yBot + 0.56, 1.05, 0.16, jengaSteelMat, cx, cz, DARK_MULLION);
      // Intermediate concrete floor-plate slab lines inside tall multi-story blocks
      const floors = Math.max(1, Math.round(h / 4.2));
      for (let f = 1; f < floors; f++) {
        const fy = yBot + (f / floors) * h;
        addBox(leonard, w + 0.4, 0.34, d + 0.4, fy - 0.17, jengaConcreteMat, cx, cz, 0, false, PALE_SLAB);
      }
      if (glowSoffit) {
        addBox(leonard, w - 0.6, 0.22, d - 0.6, yBot - 0.24, jengaGlowMat, cx, cz, 0, false);
      }
    };

    // 2. Central Vertical Elevator/Shear Core centered in the unobstructed lot (cx=3.5, cz=-2.0), ending cleanly at 243.4m
    addBox(leonard, 13.4, 205.4, 11.4, 38.0, jengaConcreteMat, 3.5, -2.0, 0, true, DARK_CONC);

    // 3. Rising Mid-Shaft: Staggered Stacked Glass Boxes & Protruding Concrete Balcony Terraces (y = 38..174m)
    //    100% strictly inside unobstructed DoITT envelope: X in [-15.2, +22.2], Z in [-16.1, +12.0] (ZERO neighbor clipping!)
    const midBlocks = [
      // [yBot, yTop, w, d, cx, cz, padX, padZ]
      [38.0, 50.0, 23.8, 19.6, 2.4, -1.6, 1.4, 1.2],
      [50.0, 62.5, 25.0, 18.8, 5.2, -3.2, 1.5, 1.3],
      [62.5, 75.5, 23.0, 20.0, 1.6, -1.0, 1.4, 1.3],
      [75.5, 88.5, 25.4, 18.4, 5.8, -3.4, 1.5, 1.2],
      [88.5, 102.0, 22.8, 19.2, 1.0, -2.6, 1.4, 1.3],
      [102.0, 115.5, 25.2, 18.6, 6.0, -0.6, 1.5, 1.2],
      [115.5, 129.5, 23.6, 19.2, 0.6, -3.6, 1.5, 1.3],
      [129.5, 144.0, 24.8, 18.2, 6.4, -0.8, 1.6, 1.3],
      [144.0, 159.0, 22.4, 19.0, 0.2, -0.4, 1.6, 1.3],
      [159.0, 174.0, 24.4, 17.8, 6.8, -4.0, 1.6, 1.4],
    ];
    for (const [yb, yt, w, d, cx, cz, px, pz] of midBlocks) {
      addJengaBlock(yb, yt, w, d, cx, cz, px, pz, false);
    }

    // 4. DRAMATIC TOP 15 PENTHOUSE STORIES (y = 174.0 -> 250.2m):
    //    Iconic wildly staggered, boldly overhanging cantilevered glass Jenga blocks!
    //    Every slab strictly within X in [-15.2, +22.2], Z in [-16.1, +12.0] (ZERO neighbor/road clipping!)
    const penthouseJenga = [
      // [yBot, yTop, w, d, cx, cz, padX, padZ]
      [174.0, 183.5, 23.4, 16.8, -2.0,  1.2, 1.3, 1.2],
      [183.5, 192.5, 22.8, 16.2,  9.2, -5.8, 1.3, 1.2],
      [192.5, 201.5, 21.8, 17.6, -2.6, -5.2, 1.3, 1.2],
      [201.5, 210.5, 24.2, 15.6,  8.6,  2.4, 1.3, 1.2],
      [210.5, 219.0, 21.6, 17.2, -3.0,  1.6, 1.2, 1.2],
      [219.0, 227.5, 22.6, 16.0,  9.4, -6.2, 1.2, 1.2],
      [227.5, 236.0, 20.6, 16.8, -2.4, -5.4, 1.2, 1.2],
      [236.0, 243.4, 21.2, 15.2,  8.8,  1.8, 1.2, 1.1],
      // Crowning signature floating glass penthouse box reaching EXACT 250.2m!
      [243.4, 250.14, 19.0, 14.6, 1.2, -3.6, 1.0, 1.0],
    ];
    for (const [yb, yt, w, d, cx, cz, px, pz] of penthouseJenga) {
      addJengaBlock(yb, yt, w, d, cx, cz, px, pz, true);
    }

    // Crisp crown penthouse terrace glow rim at EXACT 250.2m
    addBox(leonard, 15.4, 0.55, 11.8, 249.65, jengaGlowMat, 1.2, -3.6, 0, false);

    // Leonard Street (-Z) Grand Glass Lobby Portal + Church Street (+X) Secondary Portal
    addGrandRevolvingPortal(leonard, 2.5, -16.1, Math.PI, 12.6, 8.4, {
      frameMat: jengaSteelMat,
      frameTint: DARK_MULLION,
      surroundMat: jengaConcreteMat,
      surroundTint: DARK_CONC,
      accentMat: jengaSteelMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.5,
      canopyY: 4.0,
    });
    addGrandRevolvingPortal(leonard, 22.1, -1.8, Math.PI * 0.5, 9.2, 7.4, {
      frameMat: jengaSteelMat,
      frameTint: DARK_MULLION,
      surroundMat: jengaConcreteMat,
      surroundTint: DARK_CONC,
      accentMat: jengaSteelMat,
      style: "modern",
      revolvingCount: 1,
      canopyDepth: 2.3,
      canopyY: 3.8,
    });
  }

  // =========================================================================
  // 3. 30 PARK PLACE — FOUR SEASONS PRIVATE RESIDENCES (BIN 1089428, 282.2m)
  //    Robert A.M. Stern's refined classic cast-limestone Neo-Classical supertall
  //    with vertical bay mullions, symmetrical setbacks, stone finials & peaked crown
  // =========================================================================
  {
    const ROT = -0.527239; // -30.21 deg: -Z = NNE (Park Place), +Z = SSW (Barclay St), -X = WNW (Church St), +X = ESE (Broadway)
    const pp30 = placeAt(40.712838, -74.009152, ROT);
    pp30.name = "Thirty_Park_Place";
    pp30.userData = {
      heroBin: 1089428,
      heroName: "30 Park Place (Four Seasons Downtown)",
    };

    // Material 1 (DC 1): Warm Indiana Cast-Limestone Trim (pilasters, cornices, setbacks, finials, peaked crown)
    const pp30TrimMat = createWeatheredStoneMaterial({
      color: 0xf1e8d8,
      roughness: 0.77,
      metalness: 0.04,
      weathering: 0.52,
      blockW: 1.5,
      blockH: 0.62,
      seed: 33.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Cast-Limestone Vertical-Bay Neo-Classical Facade (with limestone piers + deep bronze windows)
    const pp30Tex = makeFacadeTexture({
      bg: "#ece2d0",
      win: "#283848",
      winDeep: "#141f2a",
      mullion: "#ded3be",
      sill: "#f6efe0",
      cols: 8,
      rows: 16,
      winW: 0.54,
      winH: 0.68,
      verticalRibs: true,
      ribWidth: 0.18,
      horizontalBands: true,
      rainStreaks: 0.44,
      seedOffset: 304,
    });
    const pp30Em = makeFacadeTexture({
      lit: "#ffe3a4",
      cols: 8,
      rows: 16,
      winW: 0.54,
      winH: 0.68,
      isEmissive: true,
      seedOffset: 304,
    });
    const pp30Pbr = makeFacadePbrMap({
      cols: 8,
      rows: 16,
      winW: 0.54,
      winH: 0.68,
      matRough: 0.78,
      matMetal: 0.04,
      winRough: 0.11,
      winMetal: 0.58,
    });
    const pp30FacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: pp30Tex,
      roughnessMap: pp30Pbr,
      metalnessMap: pp30Pbr,
      emissive: 0xffe09c,
      emissiveMap: pp30Em,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.56,
      metricTile: [20, 48],
      roofMat: pp30TrimMat,
      nightEmissives,
      baseIntensity: 1.08,
      seed: 33.2,
    });

    // Material 3 (DC 3): Classic Architectural Bronze (gilded base -> tinted dark bronze for marquees/mullions & bright gold for crown!)
    const pp30BronzeMat = createPatinaMetalMaterial({
      color: 0xdab464,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.04,
      envMapIntensity: 1.42,
      seed: 33.3,
      vertexColors: true,
    });

    // Material 4 (DC 4): Warm illuminated crown lantern glow
    const pp30CrownGlowMat = mats.warmCrownGlow;

    const DARK_BRONZE = 0x423526;
    const WARM_STONE_DARK = 0xd6cab6;

    // Exact verified DoITT chamfered polygon (inset 0.35m)
    const pp30Pts = [
      [17.95, -21.75],
      [17.95, 21.7],
      [-15.3, 21.7],
      [-18.25, 18.4],
      [-18.25, -18.5],
      [-15.3, -21.75],
    ];
    addFoundationShapeApron(pp30, pp30Pts, 0.22, 0, 0, -2.5, 0.06);

    // Helper: Sculpted vertical bay pilasters + corner piers around any symmetrical rectangular shaft
    const addClassicalPilasters = (w, d, yBot, yTop, baysX, baysZ) => {
      const h = yTop - yBot;
      const hx = w * 0.5;
      const hz = d * 0.5;
      // Corner stone quoins / piers
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(pp30, 1.55, h, 1.55, yBot, pp30TrimMat, sx * (hx - 0.45), sz * (hz - 0.45));
        }
      }
      // Tall vertical limestone bay mullions along North/South (-Z/+Z) faces
      for (let i = 1; i < baysX; i++) {
        const px = -hx + (i / baysX) * w;
        addBox(pp30, 0.72, h, 0.62, yBot, pp30TrimMat, px,  hz + 0.16);
        addBox(pp30, 0.72, h, 0.62, yBot, pp30TrimMat, px, -hz - 0.16);
      }
      // Tall vertical limestone bay mullions along East/West (+X/-X) faces
      for (let j = 1; j < baysZ; j++) {
        const pz = -hz + (j / baysZ) * d;
        addBox(pp30, 0.62, h, 0.72, yBot, pp30TrimMat,  hx + 0.16, pz);
        addBox(pp30, 0.62, h, 0.72, yBot, pp30TrimMat, -hx - 0.16, pz);
      }
    };

    // Helper: Carved Neo-Classical Limestone Corner Obelisk / Urn Finials
    const addCornerFinials = (hx, hz, yBase, scale = 1.0) => {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const fx = sx * hx;
          const fz = sz * hz;
          addBox(pp30, 1.9 * scale, 2.2 * scale, 1.9 * scale, yBase, pp30TrimMat, fx, fz);
          addCyl(pp30, 0.22 * scale, 0.78 * scale, 3.6 * scale, 8, yBase + 2.2 * scale, pp30TrimMat, fx, fz);
          addCyl(pp30, 0.36 * scale, 0.36 * scale, 0.6 * scale, 8, yBase + 5.7 * scale, pp30BronzeMat, fx, fz);
        }
      }
    };

    // 1. Monumental Rusticated Cast-Limestone Base Podium (y = -0.2..41.2m) + outset stringcourses & cornice (ZERO coplanar z-fighting!)
    addPolyExtrude(pp30, pp30Pts, -0.2, 41.4, pp30FacadeMat, true);
    // Outset (+0.30m) rusticated lower belt course & (+0.34m) crowning classical cornice strictly inside DoITT polygon
    addPolyExtrude(pp30, outsetPolygon(pp30Pts, 0.30), 12.2, 1.25, pp30TrimMat, true, WARM_STONE_DARK);
    addPolyExtrude(pp30, outsetPolygon(pp30Pts, 0.20), 40.35, 0.85, pp30TrimMat, true, WARM_STONE_DARK);
    addPolyExtrude(pp30, outsetPolygon(pp30Pts, 0.34), 41.2, 1.55, pp30TrimMat, true);
    const pp30ParapetHole = [
      [16.8, -20.6],
      [-14.4, -20.6],
      [-17.1, -17.6],
      [-17.1, 17.5],
      [-14.4, 20.6],
      [16.8, 20.6],
    ];
    addPolyExtrude(pp30, pp30Pts, 42.75, 1.55, pp30TrimMat, true, null, { holes: [pp30ParapetHole] });

    // 2. Main Vertical-Bay Classical Limestone Shaft (y = 42.75..115.2m)
    addBox(pp30, 31.6, 72.45, 34.4, 42.75, pp30FacadeMat);
    addClassicalPilasters(31.6, 34.4, 42.75, 115.2, 6, 6);
    addBox(pp30, 32.8, 1.35, 35.6, 115.2, pp30TrimMat); // Classical belt cornice
    addParapetRim(pp30, 32.0, 34.8, 116.55, 1.45, 0.9, pp30TrimMat);

    // 3. First Upper Setback (y = 116.55..183.2m)
    addBox(pp30, 28.4, 66.65, 30.2, 116.55, pp30FacadeMat);
    addClassicalPilasters(28.4, 30.2, 116.55, 183.2, 5, 5);
    addBox(pp30, 29.6, 1.35, 31.4, 183.2, pp30TrimMat);
    addParapetRim(pp30, 28.8, 30.6, 184.55, 1.55, 0.95, pp30TrimMat);
    addCornerFinials(13.8, 14.7, 184.6, 0.85);

    // 4. Symmetrical Upper Setback Terraces & Loggias (y = 184.55..252.65m)
    // Tier A (y = 184.55..223.2m)
    addBox(pp30, 23.6, 38.65, 24.8, 184.55, pp30FacadeMat);
    addClassicalPilasters(23.6, 24.8, 184.55, 223.2, 4, 4);
    addBox(pp30, 24.8, 1.4, 26.0, 223.2, pp30TrimMat);
    addParapetRim(pp30, 24.0, 25.2, 224.6, 1.65, 0.95, pp30TrimMat);
    addCornerFinials(11.4, 12.0, 224.8, 0.95);

    // Tier B (y = 224.6..251.2m) — Penthouse Loggia Tier with tall bronze-mullioned terrace bays
    addBox(pp30, 18.6, 26.6, 19.4, 224.6, pp30FacadeMat);
    addClassicalPilasters(18.6, 19.4, 224.6, 251.2, 4, 4);
    addBox(pp30, 19.8, 1.45, 20.6, 251.2, pp30TrimMat);
    addParapetRim(pp30, 19.0, 19.8, 252.65, 1.65, 0.9, pp30TrimMat);
    addCornerFinials(9.0, 9.4, 252.8, 1.0);

    // 5. Illuminated Peaked Limestone Crown (y = 252.65 -> 282.2m)
    // Tall classical illuminated lantern drum framed by sculpted limestone corner piers
    addBox(pp30, 13.8, 13.55, 14.4, 252.65, pp30CrownGlowMat, 0, 0, 0, false);
    addClassicalPilasters(14.4, 15.0, 252.65, 266.2, 3, 3);
    addBox(pp30, 15.6, 1.5, 16.2, 266.2, pp30TrimMat); // Crown entablature cornice
    // Sculpted bronze mullion grilles over the glowing crown windows
    for (const mx of [-2.4, 2.4]) {
      addBox(pp30, 0.35, 13.4, 14.8, 252.75, pp30BronzeMat, mx, 0, 0, false, DARK_BRONZE);
    }
    for (const mz of [-2.5, 2.5]) {
      addBox(pp30, 14.2, 13.4, 0.35, 252.75, pp30BronzeMat, 0, mz, 0, false, DARK_BRONZE);
    }

    // Stepped Peaked Cast-Limestone Pyramid Crown (y = 267.7 -> 278.6m) via watertight lofted prism!
    const yPeak0 = 267.7;
    const yPeak1 = 278.6;
    const hx0 = 7.1, hz0 = 7.4;
    const hx1 = 1.8, hz1 = 1.9;
    addLoftedPrism(
      pp30,
      [[-hx0, yPeak0, -hz0], [-hx0, yPeak0, hz0], [hx0, yPeak0, hz0], [hx0, yPeak0, -hz0]],
      [[-hx1, yPeak1, -hz1], [-hx1, yPeak1, hz1], [hx1, yPeak1, hz1], [hx1, yPeak1, -hz1]],
      pp30TrimMat,
      true
    );
    // Stepped classical limestone crown ribs & glowing gilded-bronze lantern finial reaching EXACT 282.2m!
    addBox(pp30, 11.4, 1.1, 11.8, 271.2, pp30TrimMat);
    addBox(pp30, 7.6, 1.0, 7.9, 274.8, pp30TrimMat);
    addCyl(pp30, 1.0, 1.45, 1.4, 12, 278.6, pp30CrownGlowMat, 0, 0, false);
    addCyl(pp30, 0.14, 0.65, 2.2, 10, 280.0, pp30BronzeMat); // Exact apex = 282.2m!

    // 6. Park Place (-Z) Double-Height Bronze Marquee Entrance + Barclay St (+Z) Four Seasons Hotel Portal
    addGrandRevolvingPortal(pp30, 0, -21.6, Math.PI, 12.6, 9.4, {
      frameMat: pp30BronzeMat,
      frameTint: DARK_BRONZE,
      surroundMat: pp30TrimMat,
      accentMat: pp30BronzeMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.1,
      canopyY: 4.3,
    });
    addGrandRevolvingPortal(pp30, 0, 21.6, 0, 11.4, 8.6, {
      frameMat: pp30BronzeMat,
      frameTint: DARK_BRONZE,
      surroundMat: pp30TrimMat,
      accentMat: pp30BronzeMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 4.1,
    });
  }

  // =========================================================================
  // 4. 125 GREENWICH STREET (BIN 1090832, 278.0m)
  //    Rafael Vinoly's ultra-slender rounded-corner curved-glass pencil supertall
  //    with recessed exposed-concrete structural I-beam side reveals & open glass crown
  // =========================================================================
  {
    const ROT = -0.507701; // -29.09 deg: -X = WNW (Greenwich St), +X = ESE (Trinity Pl), -Z = NNE (Thames St), +Z = SSW (Albany St)
    const g125 = placeAt(40.709109, -74.012769, ROT);
    g125.name = "One_Twenty_Five_Greenwich";
    g125.userData = {
      heroBin: 1090832,
      heroName: "125 Greenwich Street",
    };

    // Material 1 (DC 1): Architectural Exposed Concrete (twin vertical I-beam spines, mechanical reveals, roof cap)
    const g125ConcMat = createWeatheredStoneMaterial({
      color: 0xd8d5ce,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.50,
      blockW: 2.0,
      blockH: 0.9,
      seed: 34.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Ultra-Clear Curved-Corner Curtain-Wall Glass
    const g125Tex = makeFacadeTexture({
      bg: "#c8dff0",
      win: "#4e7fa4",
      winDeep: "#254866",
      mullion: "#dce8f2",
      sill: "#b8cde0",
      spandrelTint: "#4a647c",
      cols: 12,
      rows: 20,
      winW: 0.88,
      winH: 0.80,
      horizontalRibbon: true,
      glassVariance: 1.05,
      rainStreaks: 0.14,
      seedOffset: 305,
    });
    const g125Em = makeFacadeTexture({
      lit: "#e8f4ff",
      cols: 12,
      rows: 20,
      winW: 0.88,
      winH: 0.80,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 305,
    });
    const g125Pbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.88,
      winH: 0.80,
      horizontalRibbon: true,
      matRough: 0.24,
      matMetal: 0.76,
      winRough: 0.06,
      winMetal: 0.66,
    });
    const g125GlassMat = createImperfectGlassMaterial({
      color: 0xdcf0ff,
      map: g125Tex,
      roughnessMap: g125Pbr,
      metalnessMap: g125Pbr,
      emissive: 0xffeec8,
      emissiveMap: g125Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.85,
      paneW: 26 / 12,
      paneH: 60 / 20,
      rollerWave: 1.02,
      iridescence: 0.48,
      metricTile: [26, 60],
      roofMat: g125ConcMat,
      nightEmissives,
      baseIntensity: 1.02,
      seed: 34.2,
    });

    // Material 3 (DC 3): Sleek Architectural Gunmetal/Silver Steel (crown columns, mullions, Greenwich St portal)
    const g125SteelMat = createPatinaMetalMaterial({
      color: 0xd8e2ec,
      roughness: 0.22,
      metalness: 0.86,
      patina: 0.0,
      envMapIntensity: 1.48,
      seed: 34.3,
      vertexColors: true,
    });

    // Material 4 (DC 4): Illuminated Triple-Story Open Glass Crown
    const g125CrownGlowMat = mats.coolCrownGlow;

    const RAW_CONC_DARK = 0x7b7d80;
    const GUNMETAL = 0x48525e;

    // Exact verified DoITT trapezoid footprint (inset ~0.35m)
    const g125BasePts = [
      [-14.85, 11.4],
      [-18.65, -11.35],
      [16.5, -11.2],
      [17.0, 11.75],
    ];
    addFoundationShapeApron(g125, g125BasePts, 0.22, 0, 0, -2.4, 0.06);

    // 1. Sleek 3-Story Glass & Concrete Base Podium (y = 0..14.0m) strictly inside trapezoid
    addPolyExtrude(g125, g125BasePts, -0.2, 14.2, g125ConcMat, true, RAW_CONC_DARK);
    // Double-height clear glass showroom bands tucked strictly inside trapezoid (zero neighbor hits & zero coplanar overlap!)
    addBox(g125, 28.0, 11.6, 22.1, 0.6, g125GlassMat, -0.3, 0.2);

    // Helper: Continuous CCW rounded-rectangle perimeter with crisp East/West recessed I-beam slots!
    // Center at (cx, cz), half-extents (hx, hz), corner radius R, side-reveal indent depth & half-width.
    const makeRoundedPencilFn = (hx, hz, R, slotHalfZ = 2.6, slotDepth = 1.45) => {
      const ix = hx - R;
      const iz = hz - R;
      // 8 smooth segments mapped evenly around theta in [0, 2*PI]
      const segLens = [
        iz,                 // 0: +X upper half (z: 0 -> -iz)
        Math.PI * 0.5 * R,  // 1: NE corner
        2 * ix,             // 2: -Z Thames St flat face
        Math.PI * 0.5 * R,  // 3: NW corner
        2 * iz,             // 4: -X Greenwich St face (z: -iz -> +iz)
        Math.PI * 0.5 * R,  // 5: SW corner
        2 * ix,             // 6: +Z Albany St flat face
        Math.PI * 0.5 * R,  // 7: SE corner
        iz,                 // 8: +X lower half (z: +iz -> 0)
      ];
      const totalLen = segLens.reduce((a, b) => a + b, 0);
      const cum = [0];
      for (const l of segLens) cum.push(cum[cum.length - 1] + l);

      const indentForZ = (zVal) => {
        const az = Math.abs(zVal);
        if (az >= slotHalfZ + 0.6) return 0;
        if (az <= slotHalfZ - 0.5) return slotDepth;
        const k = (slotHalfZ + 0.6 - az) / 1.1;
        return slotDepth * k * k * (3 - 2 * k);
      };

      return (theta) => {
        const u = ((theta / (Math.PI * 2)) % 1 + 1) % 1;
        const s = u * totalLen;
        let px = hx, pz = 0;
        if (s <= cum[1]) {
          const f = s / segLens[0];
          pz = -f * iz;
          px = hx - indentForZ(pz);
        } else if (s <= cum[2]) {
          const a = ((s - cum[1]) / segLens[1]) * Math.PI * 0.5;
          px = ix + Math.cos(a) * R;
          pz = -iz - Math.sin(a) * R;
        } else if (s <= cum[3]) {
          const f = (s - cum[2]) / segLens[2];
          px = ix - f * 2 * ix;
          pz = -hz;
        } else if (s <= cum[4]) {
          const a = Math.PI * 0.5 + ((s - cum[3]) / segLens[3]) * Math.PI * 0.5;
          px = -ix + Math.cos(a) * R;
          pz = -iz - Math.sin(a) * R;
        } else if (s <= cum[5]) {
          const f = (s - cum[4]) / segLens[4];
          pz = -iz + f * 2 * iz;
          px = -hx + indentForZ(pz);
        } else if (s <= cum[6]) {
          const a = Math.PI + ((s - cum[5]) / segLens[5]) * Math.PI * 0.5;
          px = -ix + Math.cos(a) * R;
          pz = iz - Math.sin(a) * R;
        } else if (s <= cum[7]) {
          const f = (s - cum[6]) / segLens[6];
          px = -ix + f * 2 * ix;
          pz = hz;
        } else if (s <= cum[8]) {
          const a = Math.PI * 1.5 + ((s - cum[7]) / segLens[7]) * Math.PI * 0.5;
          px = ix + Math.cos(a) * R;
          pz = iz - Math.sin(a) * R;
        } else {
          const f = (s - cum[8]) / segLens[8];
          pz = iz * (1 - f);
          px = hx - indentForZ(pz);
        }
        return [px, pz];
      };
    };

    const towerCx = -0.3;
    const towerCz = 0.2;
    const HX = 14.1; // W = 28.2m (X: -14.4..+13.8, well inside trapezoid [-15.2..+16.8])
    const HZ = 10.1; // D = 20.2m (Z: -9.9..+10.3, well inside [-11.5..+11.8])
    const CORNER_R = 4.6;

    // 2. Ultra-Slender Rounded-Corner Curved-Glass Shaft (y = 14.0 -> 261.0m)
    const pencilFn = makeRoundedPencilFn(HX, HZ, CORNER_R, 2.55, 1.45);
    addCurvedGlassWall(g125, {
      yBot: 14.0,
      yTop: 261.0,
      heightSegs: 16,
      radialSegs: 72,
      cx: towerCx,
      cz: towerCz,
      radiusFn: pencilFn,
      mat: g125GlassMat,
      capTop: true,
      capMat: g125ConcMat,
    });

    // 3. Signature Recessed Exposed-Concrete Structural I-Beam Side Reveals (East +X & West -X spines, y = 0..277.6m!)
    for (const side of [-1, 1]) {
      const spineX = towerCx + side * (HX - 0.55);
      // Central recessed web + proud twin outer structural concrete I-beam flanges running full 277.6m height!
      addBox(g125, 1.45, 277.6, 1.15, 0.0, g125ConcMat, spineX - side * 0.35, towerCz, 0, true, RAW_CONC_DARK);
      for (const fz of [-2.05, 2.05]) {
        addBox(g125, 1.15, 277.6, 0.92, 0.0, g125ConcMat, spineX, towerCz + fz);
      }
      // Crisp exposed-concrete horizontal structural cross-ties every 20m inside the recessed I-beam channel
      for (let ty = 26; ty <= 268; ty += 20) {
        addBox(g125, 0.85, 0.72, 4.4, ty, g125ConcMat, spineX + side * 0.12, towerCz, 0, false);
      }
    }

    // Crisp horizontal recessed concrete mechanical floor-plate reveals (floors 25, 52, 76)
    for (const my of [86.0, 166.0, 236.0]) {
      addCurvedGlassWall(g125, {
        yBot: my,
        yTop: my + 2.8,
        heightSegs: 1,
        radialSegs: 48,
        cx: towerCx,
        cz: towerCz,
        radiusFn: makeRoundedPencilFn(HX + 0.16, HZ + 0.16, CORNER_R + 0.10, 2.55, 1.45),
        mat: g125ConcMat,
        tintColor: RAW_CONC_DARK,
      });
    }

    // 4. Illuminated Triple-Story Open Glass Crown (y = 261.0 -> 278.0m!)
    // Inner glowing sky-amenity / penthouse glass lantern
    addCurvedGlassWall(g125, {
      yBot: 261.0,
      yTop: 277.2,
      heightSegs: 3,
      radialSegs: 64,
      cx: towerCx,
      cz: towerCz,
      radiusFn: makeRoundedPencilFn(HX - 0.28, HZ - 0.28, CORNER_R - 0.15, 2.55, 1.45),
      mat: g125CrownGlowMat,
      capTop: false,
      castShadow: false,
    });
    // Slim perimeter architectural steel columns framing the open triple-story crown
    for (let cxOff = -8.5; cxOff <= 8.5; cxOff += 4.25) {
      addBox(g125, 0.42, 16.4, 0.48, 261.0, g125SteelMat, towerCx + cxOff, towerCz + HZ - 0.12, 0, false, GUNMETAL);
      addBox(g125, 0.42, 16.4, 0.48, 261.0, g125SteelMat, towerCx + cxOff, towerCz - HZ + 0.12, 0, false, GUNMETAL);
    }
    // Razor-crisp floating rounded-corner roof cornice slab reaching EXACT 278.0m!
    addCurvedGlassWall(g125, {
      yBot: 276.8,
      yTop: 278.0,
      heightSegs: 1,
      radialSegs: 64,
      cx: towerCx,
      cz: towerCz,
      radiusFn: makeRoundedPencilFn(HX + 0.12, HZ + 0.12, CORNER_R + 0.08, 2.55, 1.45),
      mat: g125SteelMat,
      capTop: true,
      capMat: g125ConcMat,
    });
    // Recessed crown mechanical enclosure tucked inside the open top slab
    addBox(g125, 14.5, 9.5, 9.2, 261.0, g125ConcMat, towerCx, towerCz, 0, true, RAW_CONC_DARK);

    // 5. Greenwich Street (-X) Sleek Double-Height Glass Lobby Entrance
    addGrandRevolvingPortal(g125, -16.4, 0.0, -Math.PI * 0.5, 10.6, 8.2, {
      frameMat: g125SteelMat,
      frameTint: GUNMETAL,
      surroundMat: g125ConcMat,
      surroundTint: RAW_CONC_DARK,
      accentMat: g125SteelMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.5,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 5. MANHATTAN MUNICIPAL BUILDING (1 Centre St — BIN 1001394, 176.8m)
  //    McKim, Mead & White's iconic Beaux-Arts U-shaped limestone civic palace
  //    straddling Chambers Street, crowned by columned rotunda & gilded Civic Fame
  // =========================================================================
  {
    const ROT = -0.618485; // -35.44 deg: -X = NW (Centre St FRONT + Triumphal Arch!), +X = SE (Park Row), -Z = NE (North Wing), +Z = SW (South Wing)
    const muni = placeAt(40.712968, -74.003634, ROT);
    muni.name = "Manhattan_Municipal_Building";
    muni.userData = {
      heroBin: 1001394,
      extraBins: [1089759],
      heroName: "Manhattan Municipal Building",
    };

    // Slope-aware foundation depth check across the 118.5m North-South span
    const muniOrigin = { x: muni.position.x, z: muni.position.z };
    const muniBaseY = muni.position.y;
    const minCornerDelta = Math.min(
      0,
      sampleLocalGroundY(muniOrigin, muniBaseY, ROT, -25, -56),
      sampleLocalGroundY(muniOrigin, muniBaseY, ROT, -25, 58),
      sampleLocalGroundY(muniOrigin, muniBaseY, ROT, 24, -24),
      sampleLocalGroundY(muniOrigin, muniBaseY, ROT, 24, 24)
    );
    const apronYBot = Math.min(-2.6, minCornerDelta - 1.6);

    // Material 1 (DC 1): Carved Mount Airy Granite / Beaux-Arts Limestone Trim (columns, Triumphal Arch, rotunda, cupola)
    const muniStoneMat = createWeatheredStoneMaterial({
      color: 0xece3d3,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.62,
      blockW: 1.6,
      blockH: 0.68,
      seed: 35.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Beaux-Arts Arched-Window Buff Limestone/Granite Shaft Facade
    const muniTex = makeFacadeTexture({
      bg: "#e5dccb",
      win: "#28394a",
      winDeep: "#14202d",
      mullion: "#d2c7b3",
      sill: "#f4ede0",
      cols: 10,
      rows: 14,
      winW: 0.52,
      winH: 0.64,
      arched: "semicircular",
      verticalRibs: true,
      ribWidth: 0.14,
      rainStreaks: 0.56,
      seedOffset: 306,
    });
    const muniEm = makeFacadeTexture({
      lit: "#ffe1a0",
      cols: 10,
      rows: 14,
      winW: 0.52,
      winH: 0.64,
      arched: "semicircular",
      isEmissive: true,
      seedOffset: 306,
    });
    const muniFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: muniTex,
      emissive: 0xffe09c,
      emissiveMap: muniEm,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.62,
      metricTile: [24, 48],
      roofMat: muniStoneMat,
      nightEmissives,
      baseIntensity: 1.05,
      seed: 35.2,
    });

    // Material 3 (DC 3): Gleaming Gilded Gold ("Civic Fame" Statue!) + Dark Bronze Portals via tintColor
    const muniGoldMat = createPatinaMetalMaterial({
      color: 0xf4c95d,
      roughness: 0.19,
      metalness: 0.88,
      patina: 0.0,
      envMapIntensity: 1.56,
      seed: 35.3,
      vertexColors: true,
    });

    // Material 4 (DC 4): Warm Beaux-Arts Rotunda & Triumphal Arch Uplighting
    const muniGlowMat = mats.warmCrownGlow;

    const GRANITE_BASE = 0xc8bfb0;
    const DARK_BRONZE = 0x3b3126;

    // Exact verified U-shaped DoITT footprint polygon (inset ~0.4m)
    // Open Chambers St forecourt on Centre St (-X) sits at X in [-26.8..-10.9], Z in [-32.0..+33.2]!
    const northWingPts = [
      [-26.8, -58.2],
      [-0.4, -58.2],
      [23.7, -28.4],
      [26.4, -28.4],
      [26.4, -10.0],
      [-10.9, -10.0],
      [-10.9, -23.5],
      [-16.8, -31.8],
      [-26.8, -31.8],
    ];
    const southWingPts = [
      [-26.8, 32.9],
      [-16.8, 32.9],
      [-10.9, 24.7],
      [-10.9, 10.0],
      [26.4, 10.0],
      [26.4, 24.6],
      [23.7, 24.6],
      [-0.8, 59.5],
      [-26.8, 59.5],
    ];
    // Continuous full-footprint foundation apron under North & South wings + colonnade screen
    addFoundationShapeApron(muni, northWingPts, 0.22, 0, 0, apronYBot, 0.06);
    addFoundationShapeApron(muni, southWingPts, 0.22, 0, 0, apronYBot, 0.06);
    // Low granite plaza deck under the semicircular Centre St colonnade (leaving central Chambers St lane flush!)
    addFoundationApron(muni, 14.0, 22.0, -19.5, -21.0, apronYBot, 0.06);
    addFoundationApron(muni, 14.0, 22.0, -19.5, 21.0, apronYBot, 0.06);

    // 1. Monumental 25-Story U-Shaped Limestone Main Palace (y = -0.3..105.6m shaft + 105.6..107.8m outset cornice!)
    // North Wing & South Wing rise from street level flanking Chambers Street (end cleanly at 105.6m under cornice!)
    addPolyExtrude(muni, northWingPts, -0.3, 105.9, muniFacadeMat, true);
    addPolyExtrude(muni, southWingPts, -0.3, 105.9, muniFacadeMat, true);

    // Central Shaft BRIDGING OVER Chambers Street (y = 17.5 -> 105.6m, Z in [-10.0..+10.0], X in [-10.9..+26.4])
    // Leaves a genuine 20m-wide × 17.5m-tall open vaulted street/pedestrian pass-through right under the palace!
    addBox(muni, 37.3, 88.1, 20.0, 17.5, muniFacadeMat, 7.75, 0);
    // Vaulted coffered ceiling sitting cleanly below y = 17.5m (zero overlap with shaft!)
    addBox(muni, 37.1, 1.3, 19.9, 16.2, muniStoneMat, 7.75, 0, 0, false, GRANITE_BASE);
    // Warm golden ceiling light strips illuminating the historic Chambers St vaulted passage
    for (const lx of [-4.0, 8.0, 20.0]) {
      addBox(muni, 4.2, 0.22, 12.0, 16.02, muniGlowMat, lx, 0, 0, false);
    }

    // Outset (+0.32m / +0.42m) Beaux-Arts stringcourses, crowning 25th-floor dentil cornice & clean parapet above 107.8m -> ZERO z-fighting!
    for (const wingPts of [northWingPts, southWingPts]) {
      const beltPts = outsetPolygon(wingPts, 0.32);
      const cornicePts = outsetPolygon(wingPts, 0.42);
      addPolyExtrude(muni, beltPts, 17.2, 1.35, muniStoneMat, true, GRANITE_BASE);
      addPolyExtrude(muni, beltPts, 91.5, 1.25, muniStoneMat, true);
      addPolyExtrude(muni, cornicePts, 105.6, 2.2, muniStoneMat, true);
      addPolyExtrude(muni, wingPts, 107.8, 1.7, muniStoneMat, true);
    }
    // Matching proud stringcourses & crowning cornice across the central Chambers St bridge shaft (zero coplanar seams!)
    addBox(muni, 37.94, 1.35, 20.2, 17.2, muniStoneMat, 7.75, 0, 0, true, GRANITE_BASE);
    addBox(muni, 37.94, 1.25, 20.2, 91.5, muniStoneMat, 7.75, 0);
    addBox(muni, 38.14, 2.2, 20.3, 105.6, muniStoneMat, 7.75, 0);
    addParapetRim(muni, 37.1, 20.2, 107.8, 1.7, 1.1, muniStoneMat, 7.75, 0);

    // Grand Attic Corinthian Colonnade pilasters ringing the 23rd-25th floor upper gallery (y = 92.8..105.6m)
    for (let wz = -52; wz <= 54; wz += 6.6) {
      const colX = Math.abs(wz) > 30 ? -27.15 : -11.25;
      addCyl(muni, 0.58, 0.68, 12.8, 10, 92.8, muniStoneMat, colX, wz);
    }

    // 2. ICONIC CENTRE STREET (-X) SEMICIRCULAR CORINTHIAN STREET COLONNADE & CENTRAL TRIUMPHAL ARCH (y = 0..24.6m)!
    // Sweeping gently curved Corinthian street colonnade spanning Z = -32.0..+32.8 along the Centre St forecourt
    const colCurveX = (z) => {
      // Bowed subtly inward toward the plaza while joining cleanly into North/South wings at Z = ±32
      const t = Math.min(1.0, Math.abs(z) / 32.0);
      return -26.2 + (1.0 - t * t) * 4.4;
    };
    const colonnadeZs = [-29.0, -25.1, -21.2, -17.4, -13.6, 13.6, 17.4, 21.2, 25.1, 29.0];
    for (const cz of colonnadeZs) {
      const cx = colCurveX(cz);
      // Molded Attic column pedestal base
      addBox(muni, 2.3, 1.8, 2.3, -0.3, muniStoneMat, cx, cz, 0, true, GRANITE_BASE);
      // Tall fluted Corinthian limestone column (13.8m shaft!)
      addCyl(muni, 0.72, 0.86, 13.8, 14, 1.5, muniStoneMat, cx, cz);
      // Carved Corinthian capital abacus
      addBox(muni, 2.35, 1.15, 2.35, 15.3, muniStoneMat, cx, cz);
    }
    // Continuous curved classical entablature & roof balustrade linking the Corinthian colonnade cleanly to the Triumphal Arch piers!
    for (const side of [-1, 1]) {
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const z0 = side * (11.4 + (i / segs) * 21.4);
        const z1 = side * (11.4 + ((i + 1) / segs) * 21.4);
        const x0 = colCurveX(z0);
        const x1 = colCurveX(z1);
        const zm = (z0 + z1) * 0.5;
        const xm = (x0 + x1) * 0.5;
        const dz = z1 - z0;
        const dx = x1 - x0;
        const len = Math.hypot(dx, dz) + 0.35;
        const ang = Math.atan2(dx, dz);
        addBox(muni, 3.2, 2.7, len, 16.45, muniStoneMat, xm, zm, ang);
        addBox(muni, 1.5, 1.35, len, 19.15, muniStoneMat, xm - 0.55, zm, ang);
      }
    }

    // MONUMENTAL CENTRAL ROMAN TRIUMPHAL ARCH straddling Chambers Street at Centre St (-X, Z = 0)!
    const archX = -21.8;
    // Massive flanking Triumphal Arch limestone piers with paired giant engaged Corinthian columns (clean, zero floating stubs!)
    for (const side of [-1, 1]) {
      const pierZ = side * 8.6;
      addBox(muni, 6.4, 18.0, 6.0, -0.3, muniStoneMat, archX, pierZ, 0, true, GRANITE_BASE);
      // Paired freestanding fluted Corinthian columns facing Centre St (-X)
      for (const czOff of [-1.85, 1.85]) {
        addBox(muni, 1.9, 2.0, 1.9, -0.3, muniStoneMat, archX - 3.6, pierZ + czOff, 0, true, GRANITE_BASE);
        addCyl(muni, 0.68, 0.80, 13.6, 14, 1.7, muniStoneMat, archX - 3.6, pierZ + czOff);
        addBox(muni, 2.0, 1.1, 2.0, 15.3, muniStoneMat, archX - 3.6, pierZ + czOff);
      }
    }
    // Monumental Central Semicircular Arch Ring spanning Chambers St (outerR=8.2, innerR=5.6, springY=9.6m -> crown 17.8m!)
    const mainArchMesh = new THREE.Mesh(makeSemicircularArchGeo(8.2, 5.6, 6.4), muniStoneMat);
    mainArchMesh.rotation.y = Math.PI * 0.5;
    mainArchMesh.position.set(archX, 9.6, 0);
    mainArchMesh.castShadow = true;
    muni.add(mainArchMesh);
    // Spandrel infill wall, carved classical entablature, sculpted civic attic frieze & gilded relief tablet (y = 17.4..24.6m)
    addBox(muni, 7.2, 2.4, 23.6, 17.4, muniStoneMat, archX - 0.2, 0);
    addBox(muni, 8.2, 1.2, 24.8, 19.8, muniStoneMat, archX - 0.4, 0);
    addBox(muni, 5.8, 3.6, 18.8, 21.0, muniStoneMat, archX - 0.1, 0);
    addBox(muni, 0.8, 2.2, 7.4, 21.6, muniGoldMat, archX - 3.2, 0, 0, false); // Gilded civic relief tablet!

    // Civic Lobby Bronze Portals positioned cleanly on the flat Centre St inner bays (z = ±17.8) & proud at x = -11.38!
    for (const pz of [-17.8, 17.8]) {
      // Solid limestone reveal collar bridging cleanly from the x = -10.9 wall to the x = -11.38 portal backplane
      addBox(muni, 0.55, 8.2, 9.0, 0.0, muniStoneMat, -11.15, pz, 0, true, GRANITE_BASE);
      addGrandRevolvingPortal(muni, -11.38, pz, -Math.PI * 0.5, 8.6, 7.6, {
        frameMat: muniGoldMat,
        frameTint: DARK_BRONZE,
        surroundMat: muniStoneMat,
        accentMat: muniGoldMat,
        style: "deco",
        revolvingCount: 2,
        canopyDepth: 2.2,
        canopyY: 3.9,
      });
    }

    // 3. TERRACED MULTI-TIERED CLASSICAL COLUMNED ROTUNDA TOWER (y = 107.0 -> 170.0m, centered at X=+7.5, Z=0)
    const rotCx = 7.5;
    const rotCz = 0.0;

    // 3A. Square Beaux-Arts Tower Base Pedestal (y = 107..123m) + 4 Corner Temple Cupola Turrets!
    addBox(muni, 28.0, 16.0, 28.0, 107.0, muniFacadeMat, rotCx, rotCz);
    addBox(muni, 29.6, 1.8, 29.6, 122.0, muniStoneMat, rotCx, rotCz);
    addParapetRim(muni, 28.6, 28.6, 123.6, 1.8, 1.0, muniStoneMat, rotCx, rotCz);
    // 4 unmistakable classical corner temple turrets flanking the main rotunda!
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = rotCx + sx * 12.2;
        const tz = rotCz + sz * 12.2;
        addCyl(muni, 3.0, 3.2, 14.5, 12, 108.0, muniStoneMat, tx, tz);
        addCyl(muni, 2.2, 3.1, 3.2, 12, 122.5, muniStoneMat, tx, tz);
        addCyl(muni, 0.25, 1.8, 3.6, 10, 125.7, muniStoneMat, tx, tz);
      }
    }

    // 3B. Lower Circular Peripteral Corinthian Rotunda (y = 123.0 -> 149.0m)
    addCyl(muni, 11.2, 11.8, 5.5, 24, 123.0, muniStoneMat, rotCx, rotCz); // Drum stylobate
    addCyl(muni, 9.6, 9.6, 17.0, 24, 128.5, muniFacadeMat, rotCx, rotCz); // Inner rotunda core
    addCyl(muni, 9.85, 9.85, 14.2, 24, 129.8, muniGlowMat, rotCx, rotCz, false); // Warm illuminated loggia glow behind columns
    // 16 tall fluted Corinthian columns ringing the lower rotunda!
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const cx = rotCx + Math.cos(a) * 11.4;
      const cz = rotCz + Math.sin(a) * 11.4;
      addCyl(muni, 0.56, 0.68, 16.2, 10, 128.5, muniStoneMat, cx, cz);
    }
    // Deep circular entablature cornice & balustrade crowning the lower rotunda (y = 144.7..149.2m)
    addCyl(muni, 12.4, 12.0, 2.8, 24, 144.7, muniStoneMat, rotCx, rotCz);
    addCyl(muni, 11.0, 11.8, 1.8, 24, 147.5, muniStoneMat, rotCx, rotCz);

    // 3C. Upper Slender Columned Lantern Drum (y = 149.0 -> 163.0m)
    addCyl(muni, 6.2, 6.6, 13.0, 20, 149.0, muniGlowMat, rotCx, rotCz, false);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = rotCx + Math.cos(a) * 7.45;
      const cz = rotCz + Math.sin(a) * 7.45;
      addCyl(muni, 0.42, 0.50, 11.8, 8, 149.5, muniStoneMat, cx, cz);
    }
    addCyl(muni, 8.2, 7.9, 1.9, 20, 161.2, muniStoneMat, rotCx, rotCz);

    // 3D. Stepped Conical Classical Cupola Dome & Pedestal (y = 163.0 -> 169.4m)
    addCyl(muni, 4.6, 7.2, 3.2, 20, 163.0, muniStoneMat, rotCx, rotCz);
    addCyl(muni, 2.2, 4.6, 2.4, 16, 166.2, muniStoneMat, rotCx, rotCz);
    addCyl(muni, 1.45, 1.95, 1.2, 14, 168.4, muniStoneMat, rotCx, rotCz);

    // 4. GLEAMING GILDED GOLD "CIVIC FAME" STATUE & SPIRE (y = 169.6 -> 176.8m EXACT!)
    // Gilded orb base + neoclassical draped standing statue + outstretched crown-bearing arm & spire finial
    addCyl(muni, 1.15, 1.35, 0.8, 12, 169.6, muniGoldMat, rotCx, rotCz); // Pedestal orb
    addCyl(muni, 0.62, 1.05, 3.2, 10, 170.4, muniGoldMat, rotCx, rotCz); // Draped classical lower figure
    addCyl(muni, 0.72, 0.58, 1.8, 10, 173.6, muniGoldMat, rotCx, rotCz); // Torso & shoulders
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), muniGoldMat);
    head.position.set(rotCx, 175.85, rotCz);
    muni.add(head);
    // Raised left arm lifting the 5-boroughs mural crown & gilded laurel wreath up to exact 176.8m!
    addRibStrut(
      muni,
      new THREE.Vector3(rotCx, 174.8, rotCz - 0.55),
      new THREE.Vector3(rotCx - 0.65, 176.15, rotCz - 1.12),
      0.26,
      0.26,
      muniGoldMat,
      false
    );
    const crownWreath = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 6, 12), muniGoldMat);
    crownWreath.position.set(rotCx - 0.65, 176.22, rotCz - 1.12);
    muni.add(crownWreath);
    // Right arm holding the NYC shield & olive branch
    addRibStrut(
      muni,
      new THREE.Vector3(rotCx, 174.8, rotCz + 0.55),
      new THREE.Vector3(rotCx - 0.55, 174.1, rotCz + 1.45),
      0.26,
      0.26,
      muniGoldMat,
      false
    );
    // Subtle gilded lightning finial tip reaching EXACT 176.80m!
    addCyl(muni, 0.06, 0.14, 0.90, 8, 175.9, muniGoldMat, rotCx, rotCz, false);
  }

  // =========================================================================
  // 6A. 33 THOMAS STREET — AT&T LONG LINES BUILDING (BIN 1085517, 167.5m)
  //     John Carl Warnecke's iconic windowless Brutalist pink-grey Swedish-granite
  //     fortress with monolithic cantilevered ventilation towers & recessed louvers!
  // =========================================================================
  {
    const ROT = -0.537692; // -30.81 deg: +Z = SSW (Thomas St), -Z = NNE (Worth St), -X = WNW (Church St), +X = ESE (Broadway)
    const t33 = placeAt(40.716531, -74.005892, ROT);
    t33.name = "Thirty_Three_Thomas_Street";
    t33.userData = {
      heroBin: 1085517,
      heroName: "33 Thomas Street (AT&T Long Lines)",
    };

    // Material 1 (DC 1): Flame-treated Pink-Grey Swedish Granite Precast Brutalist Cladding
    const t33GraniteMat = createWeatheredStoneMaterial({
      color: 0xcab5ae,
      roughness: 0.84,
      metalness: 0.04,
      weathering: 0.72,
      blockW: 2.2,
      blockH: 1.45,
      seed: 36.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Deep Charcoal-Dark Recessed Concrete Louver Cavities & Bunker Steel
    const t33LouverMat = createPatinaMetalMaterial({
      color: 0x363b42,
      roughness: 0.52,
      metalness: 0.44,
      patina: 0.04,
      envMapIntensity: 0.85,
      seed: 36.2,
      vertexColors: true,
    });

    const GRANITE_DARK = 0x877772;
    const GRANITE_LIGHT = 0xcab5ae;
    const DEEP_CAVITY = 0x1a1d22;

    // Exact verified 60.22m × 36.69m footprint foundation apron
    addFoundationApron(t33, 59.6, 36.0, 0, 0, -2.5, 0.06);

    // 1. Stark Recessed Brutalist Bunker Podium (y = 0..15.0m)
    // Recessed windowless dark-granite base creating dramatic brutalist overhangs beneath the upper ventilation towers
    addBox(t33, 52.8, 15.2, 30.8, -0.2, t33GraniteMat, 0, 0, 0, true, GRANITE_DARK);
    // Heavy monolithic brutalist sloped-buttress podium piers supporting the cantilevered service towers
    for (const sx of [-24.0, -8.5, 8.5, 24.0]) {
      for (const sz of [-15.8, 15.8]) {
        addBox(t33, 4.4, 15.2, 3.2, -0.2, t33GraniteMat, sx, sz, 0, true, GRANITE_DARK);
      }
    }
    // Deep recessed Thomas Street (+Z) stark bunker security entrance (authentic fortress aesthetic!)
    addBox(t33, 12.0, 6.2, 2.2, 0.0, t33LouverMat, 0, 15.6, 0, false, DEEP_CAVITY);
    addBox(t33, 13.4, 1.2, 3.4, 6.0, t33GraniteMat, 0, 16.1, 0, true, GRANITE_LIGHT);
    // Twin dark steel blast/security doors with minimal recessed entry illumination (global detail -> 0 extra DC!)
    for (const dx of [-2.4, 2.4]) {
      addBox(t33, 3.4, 4.4, 0.35, 0.05, t33LouverMat, dx, 16.45, 0, false);
    }
    addBox(t33, 8.8, 0.28, 0.85, 5.7, sharedWarmLobbyMat, 0, 16.3, 0, false);

    // 2. Central Monolithic Windowless Pink-Grey Swedish-Granite Fortress Core (y = 14.0 -> 161.0m)
    addBox(t33, 48.0, 147.0, 29.2, 14.0, t33GraniteMat, 0, 0, 0, true, GRANITE_LIGHT);
    // Subtle vertical precast granite panel ribs along central Thomas (+Z) & Worth (-Z) walls
    for (const rx of [-11.5, -5.8, 0.0, 5.8, 11.5]) {
      addBox(t33, 0.75, 144.0, 0.55, 15.0, t33GraniteMat, rx,  14.7, 0, false, GRANITE_DARK);
      addBox(t33, 0.75, 144.0, 0.55, 15.0, t33GraniteMat, rx, -14.7, 0, false, GRANITE_DARK);
    }

    // 3. SIX ICONIC TOWERING CANTILEVERED RECTANGULAR VENTILATION & SERVICE TOWERS!
    // Strictly inside exact verified DoITT bounds: X in [-29.8, +29.8], Z in [-18.0, +18.0]
    // 3A. Four Bold Flanking North/South Rectangular Towers (Thomas St +Z & Worth St -Z, y = 14.0 -> 165.5m)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tx = sx * 21.4;
        const tz = sz * 14.4;
        // Main cantilevered monolith shaft projecting to Z = ±18.0m
        addBox(t33, 14.8, 151.5, 7.2, 14.0, t33GraniteMat, tx, tz, 0, true, GRANITE_LIGHT);
        // Sculpted beveled granite underside corbel cantilever (y = 11.2 -> 14.2m)
        addBox(t33, 13.8, 3.0, 5.6, 11.2, t33GraniteMat, tx, tz - sz * 0.6, 0, true, GRANITE_DARK);
        // Deep recessed vertical shadow reveal separating tower from central core
        addBox(t33, 1.1, 149.0, 1.4, 15.0, t33LouverMat, sx * 13.7, sz * 14.8, 0, false, DEEP_CAVITY);
      }
    }

    // 3B. Two Monumental End Cantilevered Service Towers (Church St -X & Broadway +X, y = 15.0 -> 167.5m EXACT!)
    for (const side of [-1, 1]) {
      const ex = side * 26.2; // projects out to X = ±29.8m (strictly inside ±30.09m!)
      addBox(t33, 7.2, 152.5, 18.8, 15.0, t33GraniteMat, ex, 0, 0, true, GRANITE_LIGHT);
      // Brutalist stepped corbel underside cantilever
      addBox(t33, 5.4, 3.2, 17.4, 11.8, t33GraniteMat, ex - side * 0.6, 0, 0, true, GRANITE_DARK);
      // Recessed vertical architectural slots flanking the end towers
      for (const fz of [-9.6, 9.6]) {
        addBox(t33, 1.8, 150.0, 1.2, 15.5, t33LouverMat, side * 24.4, fz, 0, false, DEEP_CAVITY);
      }
    }

    // 4. ICONIC RECESSED DARK-CONCRETE HORIZONTAL & VERTICAL MECHANICAL LOUVER SLITS (10th & 29th Floors!)
    //    The hallmark of 33 Thomas Street's terrifying brutalist silhouette!
    const addLouverBand = (yBot, yTop) => {
      const h = yTop - yBot;
      // Central Thomas (+Z) & Worth (-Z) giant recessed intake cavities
      for (const sz of [-1, 1]) {
        // Dark deep shadow cavity
        addBox(t33, 25.4, h, 1.4, yBot, t33LouverMat, 0, sz * 14.55, 0, false, DEEP_CAVITY);
        // Deep overhanging brutalist granite hood lintel & sill
        addBox(t33, 26.2, 0.9, 1.6, yTop - 0.1, t33GraniteMat, 0, sz * 14.85, 0, true, GRANITE_DARK);
        addBox(t33, 26.2, 0.8, 1.5, yBot - 0.7, t33GraniteMat, 0, sz * 14.80, 0, false, GRANITE_DARK);
        // Crisp 3D angled brutalist concrete/steel horizontal & vertical baffle louver blades!
        const slatCount = Math.max(4, Math.round(h / 1.35));
        for (let k = 1; k < slatCount; k++) {
          const sy = yBot + (k / slatCount) * h;
          addBox(t33, 25.0, 0.24, 0.9, sy, t33LouverMat, 0, sz * 14.95, 0, false);
        }
        for (const vx of [-9.5, -3.2, 3.2, 9.5]) {
          addBox(t33, 0.48, h, 1.05, yBot, t33GraniteMat, vx, sz * 14.82, 0, false, GRANITE_DARK);
        }
      }
      // Matching recessed dark intake louver slits on East (+X) & West (-X) end ventilation towers!
      for (const side of [-1, 1]) {
        addBox(t33, 1.1, h, 14.2, yBot, t33LouverMat, side * 29.22, 0, 0, false, DEEP_CAVITY);
        const slatCount = Math.max(4, Math.round(h / 1.35));
        for (let k = 1; k < slatCount; k++) {
          const sy = yBot + (k / slatCount) * h;
          addBox(t33, 0.68, 0.24, 13.8, sy, t33LouverMat, side * 29.48, 0, 0, false);
        }
      }
    };

    // 10th-floor iconic deep louver band (y = 54.0 -> 63.0m)
    addLouverBand(54.0, 63.0);
    // 29th-floor massive crowning exhaust louver gallery (y = 145.5 -> 156.5m)
    addLouverBand(145.5, 156.5);

    // 5. Fortress Rooftop Mechanical Parapet & Microwave Bunker Crown (y = 161.0 -> 167.5m)
    addParapetRim(t33, 48.2, 29.4, 160.8, 3.6, 1.4, t33GraniteMat, 0, 0, GRANITE_DARK);
    // Recessed rooftop exhaust penthouse & dark mechanical cooling louvers
    addBox(t33, 30.0, 5.4, 18.0, 161.0, t33LouverMat, 0, 0, 0, true);
    addBox(t33, 31.2, 1.1, 19.2, 166.2, t33GraniteMat, 0, 0, 0, true, GRANITE_DARK);
  }

  // =========================================================================
  // 6B. NEW YORK CITY HALL (City Hall Park — BIN 1079147, 36.6m)
  //     Federalist / French-Renaissance white-marble civic pavilion with broad
  //     front marble steps, Ionic portico colonnade, projecting wings, and crisp
  //     octagonal white clock-tower cupola topped by a copper dome & Justice statue!
  // =========================================================================
  {
    const ROT = -0.587537; // -33.66 deg: +Z = SSW (FRONT South facade + Steps facing City Hall Park!), -Z = NNE (Chambers St), ±X = East/West wings
    const ch = placeAt(40.712753, -74.005993, ROT);
    ch.name = "New_York_City_Hall";
    ch.userData = {
      heroBin: 1079147,
      heroName: "New York City Hall",
    };

    // Material 1 (DC 1): Luminous White Massachusetts Marble (columns, portico, steps, balustrades, cupola — tinted slate for roof!)
    const chMarbleMat = createWeatheredStoneMaterial({
      color: 0xf4f0e8,
      roughness: 0.74,
      metalness: 0.04,
      weathering: 0.44,
      blockW: 1.4,
      blockH: 0.56,
      seed: 37.1,
      vertexColors: true,
    });

    // Material 2 (DC 2): Federalist / French-Renaissance Arched-Window White Marble Pavilion Facade
    const chTex = makeFacadeTexture({
      bg: "#f2ede4",
      win: "#293a4d",
      winDeep: "#152130",
      mullion: "#e2dad0",
      sill: "#faf6ee",
      cols: 8,
      rows: 4,
      winW: 0.48,
      winH: 0.66,
      arched: "semicircular",
      verticalRibs: true,
      ribWidth: 0.13,
      rainStreaks: 0.36,
      seedOffset: 307,
    });
    const chEm = makeFacadeTexture({
      lit: "#ffe3a4",
      cols: 8,
      rows: 4,
      winW: 0.48,
      winH: 0.66,
      arched: "semicircular",
      isEmissive: true,
      seedOffset: 307,
    });
    const chFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: chTex,
      emissive: 0xffdf9a,
      emissiveMap: chEm,
      roughness: 0.76,
      metalness: 0.04,
      weathering: 0.46,
      metricTile: [18, 12],
      roofMat: chMarbleMat,
      nightEmissives,
      baseIntensity: 1.0,
      seed: 37.2,
    });

    // Material 3 (DC 3): Weathered Verdigris Copper Cupola Dome
    const chCopperMat = createPatinaMetalMaterial({
      color: 0x62aa94,
      roughness: 0.38,
      metalness: 0.44,
      patina: 0.82,
      patinaColor: 0x4d9880,
      envMapIntensity: 1.05,
      seed: 37.3,
      vertexColors: true,
    });

    // Material 4 (DC 4): Gilded Bronze / Classical Dark Bronze (Justice statue, clock bezels, bronze doors & handrails)
    const chBronzeMat = createPatinaMetalMaterial({
      color: 0xe6c064,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.05,
      envMapIntensity: 1.40,
      seed: 37.4,
      vertexColors: true,
    });

    const SLATE_ROOF = 0x4b535e;
    const MARBLE_PLINTH = 0xded8cc;
    const DARK_BRONZE = 0x3b3126;

    // Exact verified DoITT H/U-shaped footprint polygon (inset ~0.3m)
    const chPts = [
      [-32.9, -13.85],
      [-9.0, -13.85],
      [-9.0, -17.25],
      [8.7, -17.25],
      [8.7, -13.85],
      [32.9, -13.85],
      [32.9, 17.95],
      [21.65, 17.95],
      [21.65, 11.15],
      [8.55, 11.15],
      [8.55, 14.9],
      [-8.35, 14.9],
      [-8.35, 11.15],
      [-21.4, 11.15],
      [-21.4, 17.95],
      [-32.9, 17.95],
    ];
    addFoundationShapeApron(ch, chPts, 0.22, 0, 0, -2.5, 0.06);

    // 1. Rusticated Raised White-Marble Basement Plinth (y = 0..2.2m)
    addPolyExtrude(ch, chPts, -0.25, 2.45, chMarbleMat, true, MARBLE_PLINTH);

    // 2. Main 2-Story Federalist White-Marble Civic Pavilion & Projecting East/West Wings (y = 2.2..13.8m)
    // Central main hall block (X: -21.5..+21.5, Z: -13.85..+11.15)
    addBox(ch, 43.0, 11.6, 25.0, 2.2, chFacadeMat, 0, -1.35);
    // Projecting West Wing (X: -32.9..-21.4, Z: -13.85..+17.95) & East Wing (X: +21.65..+32.9, Z: -13.85..+17.95)
    addBox(ch, 11.5, 11.6, 31.8, 2.2, chFacadeMat, -27.15, 2.05);
    addBox(ch, 11.3, 11.6, 31.8, 2.2, chFacadeMat,  27.25, 2.05);
    // Rear North central projecting bay (X: -9.0..+8.7, Z: -17.25..-13.85)
    addBox(ch, 17.7, 11.6, 3.6, 2.2, chFacadeMat, -0.15, -15.45);

    // Classical corner Ionic pilasters & projecting mid-floor marble belt course on both projecting wings
    for (const wx of [-32.5, -21.6, 21.8, 32.5]) {
      for (const wz of [-13.5, 17.55]) {
        addBox(ch, 0.85, 11.8, 0.85, 2.2, chMarbleMat, wx, wz);
      }
    }
    // Sculpted wing front pilasters & pedimented attic crests facing South (+Z) — cleanly proud to prevent any coplanar seam!
    for (const side of [-1, 1]) {
      const wcx = side * 27.2;
      addBox(ch, 11.95, 0.55, 32.15, 7.65, chMarbleMat, wcx, 2.05); // Mid-story stringcourse
      addBox(ch, 12.15, 1.15, 32.35, 13.7, chMarbleMat, wcx, 2.05); // Deep crowning entablature cornice
      addParapetRim(ch, 11.5, 31.6, 14.85, 1.35, 0.65, chMarbleMat, wcx, 2.05);
      // Hipped dark slate roof over each wing (using chMarbleMat tinted SLATE_ROOF -> 0 extra DC!)
      addLoftedPrism(
        ch,
        [[wcx - 5.4, 14.9, -13.4], [wcx - 5.4, 14.9, 17.4], [wcx + 5.4, 14.9, 17.4], [wcx + 5.4, 14.9, -13.4]],
        [[wcx - 1.6, 17.4, -9.6], [wcx - 1.6, 17.4, 13.6], [wcx + 1.6, 17.4, 13.6], [wcx + 1.6, 17.4, -9.6]],
        chMarbleMat,
        true,
        SLATE_ROOF
      );
    }

    // Central pavilion belt course, entablature cornice, pierced white-marble rooftop balustrade & hipped slate roof
    addBox(ch, 44.2, 0.55, 25.8, 7.65, chMarbleMat, 0, -1.35);
    addBox(ch, 44.6, 1.2, 26.2, 13.7, chMarbleMat, 0, -1.35);
    addParapetRim(ch, 43.4, 25.2, 14.85, 1.4, 0.68, chMarbleMat, 0, -1.35);
    addLoftedPrism(
      ch,
      [[-21.0, 14.9, -13.4], [-21.0, 14.9, 10.6], [21.0, 14.9, 10.6], [21.0, 14.9, -13.4]],
      [[-14.5, 18.2, -7.8], [-14.5, 18.2, 5.2], [14.5, 18.2, 5.2], [14.5, 18.2, -7.8]],
      chMarbleMat,
      true,
      SLATE_ROOF
    );

    // 3. ICONIC SOUTH-FACING IONIC PORTICO COLONNADE (+Z, X in [-8.4..+8.6], Z = +11.15..+14.9)!
    // Lower rusticated 5-bay arched loggia arcade (y = 2.2..7.8m) supporting the grand 2nd-story Ionic portico
    addBox(ch, 17.2, 0.7, 4.0, 7.35, chMarbleMat, 0.1, 13.0);
    for (const px of [-7.6, -4.6, -1.5, 1.7, 4.8, 7.8]) {
      addBox(ch, 1.15, 5.3, 1.25, 2.15, chMarbleMat, px, 14.3, 0, true, MARBLE_PLINTH);
    }
    for (const ax of [-6.1, -3.05, 0.1, 3.25, 6.3]) {
      const loggiaArch = new THREE.Mesh(makeSemicircularArchGeo(1.52, 1.05, 1.25), chMarbleMat);
      loggiaArch.position.set(ax, 5.9, 14.3);
      loggiaArch.castShadow = true;
      ch.add(loggiaArch);
    }
    // Second-story Ionic Portico Colonnade: 6 graceful fluted white-marble Ionic columns (y = 8.0..13.8m)
    for (const cx of [-7.6, -4.55, -1.5, 1.65, 4.7, 7.75]) {
      addBox(ch, 1.08, 0.45, 1.08, 7.95, chMarbleMat, cx, 14.25);
      addCyl(ch, 0.34, 0.42, 5.1, 12, 8.4, chMarbleMat, cx, 14.25);
      addBox(ch, 1.15, 0.42, 1.05, 13.5, chMarbleMat, cx, 14.25); // Ionic volute capital
    }
    // Portico classical entablature, stepped attic parapet & warm shadowed portico ceiling
    addBox(ch, 18.0, 1.25, 4.4, 13.85, chMarbleMat, 0.1, 13.0);
    addParapetRim(ch, 17.4, 4.0, 15.05, 1.45, 0.6, chMarbleMat, 0.1, 13.0);
    addBox(ch, 16.0, 0.2, 2.8, 7.25, sharedWarmLobbyMat, 0.1, 12.8, 0, false);

    // 4. BROAD FRONT SOUTH MARBLE GRAND STEPS (`addClassicalMonumentSteps` descending cleanly to City Hall Park!)
    const chOrigin = { x: ch.position.x, z: ch.position.z };
    const chBaseY = ch.position.y;
    addClassicalMonumentSteps(ch, 0.1, 14.6, 0, 16.4, 10, 0.34, 0.22, {
      stoneMat: chMarbleMat,
      portalMat: chMarbleMat,
      bronzeMat: chBronzeMat,
      bronzeTint: DARK_BRONZE,
      landingDepth: 1.35,
      portalZ: -3.2,
      portalCount: 3,
      portalSpacing: 4.5,
      portalWidth: 2.35,
      portalHeight: 3.9,
      archStyle: "semicircular",
      sidewalkYAtLocalX: (rx) => sampleLocalGroundY(chOrigin, chBaseY, ROT, 0.1 + rx, 19.3),
    });

    // 5. CRISP OCTAGONAL WHITE CLOCK-TOWER CUPOLA, VERDIGRIS COPPER DOME & JUSTICE STATUE (y = 17.5 -> 36.6m EXACT!)
    const cupCx = 0.0;
    const cupCz = -1.1;

    // 5A. Square Classical White-Marble Clock Base Pedestal (y = 17.5 -> 23.4m)
    addBox(ch, 8.2, 5.9, 8.2, 17.5, chMarbleMat, cupCx, cupCz);
    addBox(ch, 9.0, 0.85, 9.0, 23.1, chMarbleMat, cupCx, cupCz); // Projecting clock-stage cornice
    addParapetRim(ch, 8.6, 8.6, 23.9, 0.85, 0.45, chMarbleMat, cupCx, cupCz);
    // Sculpted corner pilasters on clock pedestal
    for (const sx of [-3.95, 3.95]) {
      for (const sz of [-3.95, 3.95]) {
        addBox(ch, 0.72, 5.7, 0.72, 17.6, chMarbleMat, cupCx + sx, cupCz + sz);
      }
    }
    // Four glowing gilded-rim circular Clock Faces facing South (+Z), North (-Z), East (+X), West (-X)!
    for (const [fx, fz, ry] of [
      [0, 4.18, 0],
      [0, -4.18, Math.PI],
      [4.18, 0, Math.PI * 0.5],
      [-4.18, 0, -Math.PI * 0.5],
    ]) {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.14, 8, 20), chBronzeMat);
      bezel.position.set(cupCx + fx, 20.6, cupCz + fz);
      bezel.rotation.y = ry;
      ch.add(bezel);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 0.12, 20), sharedWarmLobbyMat);
      dial.rotation.x = Math.PI * 0.5;
      dial.rotation.z = ry;
      dial.position.set(cupCx + fx * 0.99, 20.6, cupCz + fz * 0.99);
      dial.castShadow = false;
      ch.add(dial);
    }

    // 5B. Crisp Octagonal White Columned Cupola (y = 23.8 -> 30.8m)
    addCyl(ch, 3.65, 3.85, 0.9, 8, 23.8, chMarbleMat, cupCx, cupCz); // Octagonal plinth
    // Warm-lit recessed inner octagonal bell-lantern glass drum (global detail -> 0 extra DC!)
    addCyl(ch, 2.55, 2.65, 5.2, 8, 24.7, sharedWarmLobbyMat, cupCx, cupCz, false);
    addCyl(ch, 2.72, 2.72, 5.0, 8, 24.7, sharedPortalGlassMat, cupCx, cupCz, false);
    // 8 crisp slender fluted white-marble cupola columns at the 8 octagonal vertices!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const colX = cupCx + Math.cos(a) * 3.42;
      const colZ = cupCz + Math.sin(a) * 3.42;
      addCyl(ch, 0.24, 0.30, 5.2, 10, 24.7, chMarbleMat, colX, colZ);
      addBox(ch, 0.72, 0.32, 0.72, 29.85, chMarbleMat, colX, colZ);
    }
    // Crisp octagonal entablature cornice & attic drum (y = 29.9 -> 31.1m)
    addCyl(ch, 4.1, 3.95, 0.95, 8, 29.9, chMarbleMat, cupCx, cupCz);
    addCyl(ch, 3.25, 3.45, 0.55, 8, 30.8, chMarbleMat, cupCx, cupCz);

    // 5C. Iconic Weathered Verdigris-Copper Dome (y = 31.2 -> 34.0m)
    const domeGeo = new THREE.SphereGeometry(3.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const domeMesh = new THREE.Mesh(domeGeo, chCopperMat);
    domeMesh.scale.set(1.0, 0.88, 1.0);
    domeMesh.position.set(cupCx, 31.2, cupCz);
    domeMesh.castShadow = true;
    ch.add(domeMesh);
    // Crisp copper lantern finial collar
    addCyl(ch, 0.62, 0.92, 0.55, 12, 33.75, chCopperMat, cupCx, cupCz);

    // 5D. Classical Gilded *Lady Justice* Statue crowning the copper dome (y = 34.3 -> 36.6m EXACT!)
    addCyl(ch, 0.26, 0.44, 1.35, 10, 34.3, chBronzeMat, cupCx, cupCz); // Draped figure
    const jHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), chBronzeMat);
    jHead.position.set(cupCx, 35.85, cupCz);
    ch.add(jHead);
    // Outstretched right arm holding scales of justice + raised left arm holding sword up to exact 36.6m!
    addRibStrut(
      ch,
      new THREE.Vector3(cupCx - 0.18, 35.5, cupCz),
      new THREE.Vector3(cupCx - 0.78, 35.55, cupCz + 0.18),
      0.11,
      0.11,
      chBronzeMat,
      false
    );
    addRibStrut(
      ch,
      new THREE.Vector3(cupCx + 0.18, 35.5, cupCz),
      new THREE.Vector3(cupCx + 0.32, 36.58, cupCz + 0.12),
      0.10,
      0.10,
      chBronzeMat,
      false
    );
  }
}
