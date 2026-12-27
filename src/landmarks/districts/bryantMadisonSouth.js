import * as THREE from "three";

/**
 * District 6 Architectural Landmarks — Bryant Park, Madison Square & 42nd Street Corridor
 *
 * Pure-Code 1:1 Architectural Icons built strictly inside verified NYC DoITT footprints,
 * with real-world imperfect glass, weathered stone & patina metal shaders via `landmarkKit.js`,
 * slope-aware `+0.44m` sidewalk grounding, `-2.4m`+ dark-granite foundation aprons,
 * grand street-level entrances, and lean <= 4 DC per landmark (26 DC total across all 7 buildings):
 *
 *   1. W.R. Grace Building                         (BIN 1034196, 192.0m)
 *   2. American Radiator Building                  (BIN 1080745, 103.0m)
 *   3. Metropolitan Life Insurance Company Tower   (BIN 1016741, 213.4m)
 *   4. New York Life Building                      (BIN 1016880, 187.5m)
 *   5. One Madison                                 (BIN 1087769, 189.3m)
 *   6a. Chanin Building                            (BIN 1036152, 197.8m)
 *   6b. Daily News Building                        (BIN 1037546, 145.1m)
 */
export function buildBryantMadisonSouth(ctx) {
  const {
    nightEmissives,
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
    makePointedArchGeo,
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
    textures,
  } = ctx;

  /**
   * Computes a slope-aware sub-foundation depth (at least -2.4m, extending deeper on hills
   * such as Murray Hill / 42nd St so zero building corners ever float above sloped sidewalks).
   */
  function getSlopeApronBot(grp, rotY, corners) {
    let minDy = 0.0;
    for (const [lx, lz] of corners) {
      const dy = sampleLocalGroundY(grp.position, grp.position.y, rotY, lx, lz, true);
      if (dy < minDy) minDy = dy;
    }
    return Math.min(-2.4, minDy - 0.85);
  }

  /**
   * Places a grand revolving lobby portal dead-flush on the exact local +0.44m sidewalk elevation.
   */
  function placeGroundedPortal(grp, rotY, px, pz, faceRotY, width, height, opts) {
    const portal = addGrandRevolvingPortal(grp, px, pz, faceRotY, width, height, opts);
    portal.position.y = sampleLocalGroundY(grp.position, grp.position.y, rotY, px, pz, true);
    return portal;
  }

  /**
   * Builds a solid watertight vertical slice extruded along X whose +/-Z profile follows
   * `zHalfFn(y)` from `yBot` to `yTop` — used for W.R. Grace Building's curved travertine core
   * and sweeping 3D vertical travertine fins.
   */
  function addCurvedSkiSlopeSlice(parent, xCenter, widthX, yBot, yTop, segs, zHalfFn, mat, castShadow = true) {
    const shape = new THREE.Shape();
    const zBot = zHalfFn(yBot);
    shape.moveTo(-zBot, yBot);
    shape.lineTo(zBot, yBot);
    for (let i = 1; i <= segs; i++) {
      const y = yBot + (i / segs) * (yTop - yBot);
      shape.lineTo(zHalfFn(y), y);
    }
    for (let i = segs; i >= 0; i--) {
      const y = yBot + (i / segs) * (yTop - yBot);
      shape.lineTo(-zHalfFn(y), y);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, { depth: widthX, bevelEnabled: false });
    geo.translate(0, 0, -widthX * 0.5);
    geo.rotateY(Math.PI * 0.5);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(xCenter, 0, 0);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  /**
   * Builds one iconic Venetian gilded-bronze & backlit white-marble clock face
   * (4 faces on Metropolitan Life Insurance Company Tower, local +Z facing outward).
   */
  function addTowerClockFace(parent, cx, cy, cz, faceRotY, dialR, marbleMat, goldMat, glowMat) {
    const clk = new THREE.Group();
    clk.position.set(cx, cy, cz);
    clk.rotation.y = faceRotY;
    parent.add(clk);

    // Molded square-with-chamfer Tuckahoe marble clock surround frame
    const frameW = dialR * 2.28;
    addBox(clk, frameW, 0.72, 0.55, dialR + 0.12, marbleMat, 0, 0.14);
    addBox(clk, frameW, 0.72, 0.55, -dialR - 0.84, marbleMat, 0, 0.14);
    addBox(clk, 0.68, frameW, 0.55, -frameW * 0.5, marbleMat, -dialR - 0.44, 0.14);
    addBox(clk, 0.68, frameW, 0.55, -frameW * 0.5, marbleMat, dialR + 0.44, 0.14);

    // Backlit glowing white marble circular dial
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(dialR * 0.96, dialR * 0.96, 0.18, 28), glowMat);
    dial.rotation.x = Math.PI * 0.5;
    dial.position.set(0, 0, 0.12);
    dial.castShadow = false;
    clk.add(dial);

    // Heavy gilded-bronze outer bezel ring & inner chapter ring
    const outerBezel = new THREE.Mesh(new THREE.TorusGeometry(dialR, 0.24, 8, 28), goldMat);
    outerBezel.position.set(0, 0, 0.24);
    clk.add(outerBezel);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(dialR * 0.72, 0.08, 6, 24), goldMat);
    innerRing.position.set(0, 0, 0.26);
    clk.add(innerRing);

    // 12 raised 3D gilded-bronze Roman hour ticks (heavier at 12, 3, 6, 9)
    for (let h = 0; h < 12; h++) {
      const ang = (h / 12) * Math.PI * 2;
      const isCardinal = h % 3 === 0;
      const tickLen = isCardinal ? dialR * 0.24 : dialR * 0.17;
      const tickW = isCardinal ? 0.28 : 0.17;
      const rMid = dialR * 0.84;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(tickW, tickLen, 0.14), goldMat);
      tick.position.set(Math.sin(ang) * rMid, Math.cos(ang) * rMid, 0.27);
      tick.rotation.z = -ang;
      tick.castShadow = false;
      clk.add(tick);
    }

    // Sculpted 3D gilded-bronze hour & minute hands set to classic 10:10 + central boss
    const hourAng = (-60 * Math.PI) / 180; // 10 o'clock
    const hourLen = dialR * 0.52;
    const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.32, hourLen, 0.16), goldMat);
    hourHand.position.set(
      Math.sin(hourAng) * (hourLen * 0.42),
      Math.cos(hourAng) * (hourLen * 0.42),
      0.34
    );
    hourHand.rotation.z = -hourAng;
    hourHand.castShadow = false;
    clk.add(hourHand);

    const minAng = (60 * Math.PI) / 180; // 2 o'clock (:10)
    const minLen = dialR * 0.76;
    const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.22, minLen, 0.16), goldMat);
    minHand.position.set(
      Math.sin(minAng) * (minLen * 0.44),
      Math.cos(minAng) * (minLen * 0.44),
      0.39
    );
    minHand.rotation.z = -minAng;
    minHand.castShadow = false;
    clk.add(minHand);

    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.28, 12), goldMat);
    boss.rotation.x = Math.PI * 0.5;
    boss.position.set(0, 0, 0.36);
    clk.add(boss);
  }

  // =========================================================================
  // 1. W.R. GRACE BUILDING (1114 Ave of the Americas — Exact 192.0m, 3 DCs!)
  //    Gordon Bunshaft / SOM sweeping concave "ski-slope" white travertine
  //    & recessed black-glass skyscraper overlooking Bryant Park
  // =========================================================================
  {
    const rot = -0.503809;
    const grace = placeAt(40.754689, -73.982666, rot);
    grace.name = "W_R_Grace_Building";
    grace.userData = { heroBin: 1034196, heroName: "W.R. Grace Building" };

    const cx = -1.4; // Centered strictly inside verified DoITT [-33.71, +30.79]
    const slabW = 63.6;
    const zUpperHalf = 18.0; // Upper shaft depth = 36.0m
    const curveDepth = 10.0; // Flaring smoothly outward to +/-28.0m at ground!
    const curveTopY = 108.0;
    const curvePower = 2.6;
    const totalH = 192.0;

    const apronBot = getSlopeApronBot(grace, rot, [
      [cx - slabW * 0.5, -28.0],
      [cx + slabW * 0.5, -28.0],
      [cx - slabW * 0.5, 28.0],
      [cx + slabW * 0.5, 28.0],
    ]);

    // 3 curated architectural materials -> 3 DCs total!
    const graceTravertineMat = createWeatheredStoneMaterial({
      color: 0xf3eee4,
      roughness: 0.72,
      metalness: 0.04,
      weathering: 0.42,
      blockW: 1.85,
      blockH: 0.88,
      seed: 61.1,
    });

    const graceWallTex = makeFacadeTexture({
      bg: "#151a22",
      win: "#213244",
      winDeep: "#0c131c",
      mullion: "#f1ece2",
      sill: "#202630",
      spandrelTint: "#10151c",
      cols: 12,
      rows: 18,
      winH: 0.66,
      horizontalRibbon: true,
      terracottaFins: { color: "#f2ede3", finWidth: 0.34, shadowAlpha: 0.42 },
      seedOffset: 61,
    });
    const graceWallEm = makeFacadeTexture({
      lit: "#ffe9b8",
      cols: 12,
      rows: 18,
      winH: 0.66,
      horizontalRibbon: true,
      terracottaFins: { finWidth: 0.34 },
      isEmissive: true,
      seedOffset: 61,
    });
    const graceWallPbr = makeFacadePbrMap({
      cols: 12,
      rows: 18,
      winH: 0.66,
      horizontalRibbon: true,
      terracottaFins: { finWidth: 0.34 },
      matRough: 0.74,
      matMetal: 0.06,
      winRough: 0.06,
      winMetal: 0.66,
    });
    const graceGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: graceWallTex,
      emissive: 0xffe4ad,
      emissiveMap: graceWallEm,
      roughnessMap: graceWallPbr,
      metalnessMap: graceWallPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.72,
      paneW: 2.15,
      paneH: 3.75,
      rollerWave: 1.08,
      iridescence: 0.42,
      metricTile: [26, 68],
      roofMat: graceTravertineMat,
      nightEmissives,
      baseIntensity: 1.08,
      seed: 61.2,
    });

    const graceBronzeMat = createPatinaMetalMaterial({
      color: 0x2c2f36,
      roughness: 0.28,
      metalness: 0.78,
      patina: 0.0,
      envMapIntensity: 1.32,
      seed: 61.3,
    });

    // Exact parabolic concave ski-slope profile helper
    const graceZHalf = (y) => {
      if (y <= 0) return zUpperHalf + curveDepth;
      if (y >= curveTopY) return zUpperHalf;
      const t = y / curveTopY;
      return zUpperHalf + curveDepth * Math.pow(1.0 - t, curvePower);
    };

    // 1. Solid watertight white-travertine sweeping core (gives exact curved East & West gable walls!)
    addCurvedSkiSlopeSlice(
      grace,
      cx,
      slabW,
      apronBot,
      totalH - 1.6,
      24,
      (y) => graceZHalf(y) - 0.18,
      graceTravertineMat,
      true
    );

    // Subtle low DoITT lot-matched side annex extensions (strictly inside DoITT bounds!)
    addBox(grace, 4.2, 11.5 - apronBot, 39.2, apronBot, graceTravertineMat, 32.5, 4.6);
    addBox(grace, 2.4, 9.0 - apronBot, 9.6, apronBot, graceTravertineMat, -34.4, 10.8);

    // 2. Iconic Sweeping Concave Parabolic Curtain Walls on South (+Z, Bryant Park / 42nd St) & North (-Z, 43rd St)
    const wallSpanW = slabW - 1.8;
    for (const dir of [1, -1]) {
      const faceRotY = dir > 0 ? 0 : Math.PI;
      // Lower sweeping parabolic concave ski-slope wall (0 -> 108m) via addCurvedGlassWall
      addCurvedGlassWall(grace, {
        yBot: 0.0,
        yTop: curveTopY,
        heightSegs: 20,
        radialSegs: 16,
        width: wallSpanW,
        curveDepth,
        curvePower,
        x: cx,
        z: dir * zUpperHalf,
        rotY: faceRotY,
        mat: graceGlassMat,
        castShadow: true,
      });
      // Seamless upper vertical recessed-black-glass & travertine wall (108m -> 190.4m)
      addCurvedGlassWall(grace, {
        yBot: curveTopY,
        yTop: totalH - 1.6,
        heightSegs: 8,
        radialSegs: 16,
        width: wallSpanW,
        curveDepth: 0,
        x: cx,
        z: dir * zUpperHalf,
        rotY: faceRotY,
        mat: graceGlassMat,
        castShadow: true,
      });
      // Sub-grade dark bronze/stone plinth band below the flaring glass base
      addBox(grace, wallSpanW, 0.25 - apronBot, 0.35, apronBot, graceBronzeMat, cx, dir * (zUpperHalf + curveDepth - 0.05));
    }

    // 3. Sculpted 3D Sweeping White-Travertine Vertical Structural Fins along BOTH curved facades!
    //    Outer 14 fins sweep 100% unbroken from 192m straight down to the sidewalk;
    //    center 5 fins land cleanly atop the double-height 42nd St / 43rd St travertine portal lintels (y = 8.75m).
    const finCount = 19;
    for (let i = 0; i < finCount; i++) {
      const fx = cx - wallSpanW * 0.5 + (i / (finCount - 1)) * wallSpanW;
      const isCorner = i === 0 || i === finCount - 1;
      const inPortalSpan = Math.abs(fx - cx) < 7.4;
      const finW = isCorner ? 1.55 : 0.62;
      const finProj = isCorner ? 0.45 : 0.54;
      addCurvedSkiSlopeSlice(
        grace,
        fx,
        finW,
        inPortalSpan ? 8.75 : 0.0,
        totalH - 0.1,
        22,
        (y) => graceZHalf(y) + finProj,
        graceTravertineMat,
        isCorner
      );
    }

    // 4. Crisp 192.0m Travertine Rooftop Parapet Crown & Recessed Dark Mechanical Penthouse
    addBox(grace, slabW + 0.3, 1.8, zUpperHalf * 2 + 0.9, totalH - 1.8, graceTravertineMat, cx, 0);
    addParapetRim(grace, slabW + 0.4, zUpperHalf * 2 + 1.0, totalH - 1.8, 1.8, 1.35, graceTravertineMat, cx, 0);
    addBox(grace, slabW - 10.0, 1.35, zUpperHalf * 2 - 8.0, totalH - 1.45, graceBronzeMat, cx, 0);

    // 5. Dark-Granite Foundation Apron & Gleaming Bryant Park (42nd St) + 43rd St Plaza Portals
    addFoundationApron(grace, slabW, (zUpperHalf + curveDepth) * 2, cx, 0, apronBot, 0.06);

    // Subtle low dark-bronze sidewalk curb reveal recessed cleanly BEHIND the sweeping travertine fins (y = 0..0.55m)
    addBox(grace, wallSpanW - 2.0, 0.55, 0.45, 0.0, graceBronzeMat, cx, zUpperHalf + curveDepth - 0.35);
    addBox(grace, wallSpanW - 2.0, 0.55, 0.45, 0.0, graceBronzeMat, cx, -(zUpperHalf + curveDepth - 0.35));

    // White-travertine vestibule return housings bridging the flat portals seamlessly into the concave wall
    addBox(grace, 15.6, 8.8, 2.2, 0.0, graceTravertineMat, cx, zUpperHalf + curveDepth - 1.65);
    addBox(grace, 15.0, 8.8, 2.2, 0.0, graceTravertineMat, cx, -(zUpperHalf + curveDepth - 1.65));

    // South 42nd St / Bryant Park Grand Modern Glass-and-Travertine Plaza Entrance
    placeGroundedPortal(grace, rot, cx, zUpperHalf + curveDepth - 0.65, 0, 15.6, 8.8, {
      frameMat: graceBronzeMat,
      surroundMat: graceTravertineMat,
      accentMat: graceBronzeMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 1.9,
      canopyY: 4.15,
    });
    // North 43rd Street Plaza Entrance
    placeGroundedPortal(grace, rot, cx, -(zUpperHalf + curveDepth - 0.65), Math.PI, 15.0, 8.8, {
      frameMat: graceBronzeMat,
      surroundMat: graceTravertineMat,
      accentMat: graceBronzeMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 1.6,
      canopyY: 4.15,
    });
  }

  // =========================================================================
  // 2. AMERICAN RADIATOR BUILDING (40 W 40th St — Exact 103.0m, 4 DCs!)
  //    Raymond Hood's jewel-box jet-black manganese brick shaft with gleaming
  //    24k gilded gold-terracotta Neo-Gothic setbacks, pinnacles & gold crown
  // =========================================================================
  {
    const rot = -0.504425;
    const rad = placeAt(40.752786, -73.9838, rot);
    rad.name = "American_Radiator_Building";
    rad.userData = { heroBin: 1080745, heroName: "American Radiator Building" };

    const apronBot = getSlopeApronBot(rad, rot, [
      [-9.0, -15.0],
      [9.0, -15.0],
      [-9.0, 14.8],
      [9.0, 14.8],
    ]);

    // 4 signature Raymond Hood materials -> 4 DCs total!
    const radBlackStoneMat = createWeatheredStoneMaterial({
      color: 0x222328,
      roughness: 0.78,
      metalness: 0.06,
      weathering: 0.52,
      blockW: 0.65,
      blockH: 0.28,
      seed: 62.1,
    });

    const radBlackTex = makeFacadeTexture({
      bg: "#1e1f24",
      win: "#161d28",
      winDeep: "#090d14",
      mullion: "#2c2b30",
      sill: "#3a352b",
      cols: 6,
      rows: 14,
      winW: 0.48,
      winH: 0.64,
      verticalRibs: true,
      ribWidth: 0.22,
      arched: "pointed",
      seedOffset: 62,
    });
    const radBlackEm = makeFacadeTexture({
      lit: "#ffc864",
      cols: 6,
      rows: 14,
      winW: 0.48,
      winH: 0.64,
      arched: "pointed",
      isEmissive: true,
      seedOffset: 62,
    });
    const radBlackPbr = makeFacadePbrMap({
      cols: 6,
      rows: 14,
      winW: 0.48,
      winH: 0.64,
      arched: true,
      matRough: 0.80,
      matMetal: 0.06,
      winRough: 0.10,
      winMetal: 0.58,
    });
    const radBlackFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: radBlackTex,
      emissive: 0xffc65c,
      emissiveMap: radBlackEm,
      roughnessMap: radBlackPbr,
      metalnessMap: radBlackPbr,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.45,
      blockW: 0.52,
      blockH: 0.24,
      metricTile: [16, 46],
      roofMat: radBlackStoneMat,
      nightEmissives,
      baseIntensity: 1.38,
      seed: 62.2,
    });

    const radGoldMat = createPatinaMetalMaterial({
      color: 0xedc152,
      emissive: 0xdca02e,
      roughness: 0.22,
      metalness: 0.88,
      patina: 0.0,
      envMapIntensity: 1.50,
      nightEmissives,
      dayBase: 0.03,
      baseIntensity: 0.34,
      seed: 62.3,
    });

    const radCrownGlowMat = createImperfectGlassMaterial({
      color: 0xffe6a6,
      emissive: 0xffba42,
      roughness: 0.14,
      metalness: 0.36,
      envMapIntensity: 1.35,
      paneW: 1.6,
      paneH: 2.8,
      rollerWave: 0.65,
      iridescence: 0.22,
      nightEmissives,
      dayBase: 0.18,
      baseIntensity: 2.45,
      seed: 62.4,
    });

    // 1. Chamfered Black-Granite & Manganese-Brick Ground Podium matching verified DoITT lot!
    const basePts = [
      [-9.0, 14.7],
      [-9.0, -12.4],
      [-7.2, -15.0],
      [7.2, -15.0],
      [9.0, -12.4],
      [9.0, 14.7],
    ];
    addFoundationShapeApron(rad, basePts, 0.2, 0, 0, apronBot, 0.05);
    addPolyExtrude(rad, basePts, apronBot, 10.6 - apronBot, radBlackStoneMat, true);
    // Gleaming 24k gold-terracotta storefront frieze & chamfered 2nd-story cornice belt
    // Strictly follows chamfered basePts (|x| <= 8.98 -> ZERO clipping into neighbor party walls!)
    const baseCornicePts = [
      [-8.98, 14.72],
      [-8.98, -12.45],
      [-7.24, -15.14],
      [7.24, -15.14],
      [8.98, -12.45],
      [8.98, 14.72],
    ];
    addPolyExtrude(rad, baseCornicePts, 10.22, 0.68, radGoldMat, true);
    addBox(rad, 14.1, 0.42, 0.34, 9.85, radGoldMat, 0, -15.02);

    // Rear lower service podium wing (10.6m -> 25.0m) matching OSM rear setback
    addBox(rad, 17.8, 14.6, 5.6, 10.4, radBlackFacadeMat, 0, 11.9);
    addParapetRim(rad, 18.0, 5.8, 24.8, 1.0, 0.65, radBlackStoneMat, 0, 11.9);

    // 2. Jet-Black Manganese Brick Main Shaft (10.6m -> 68.0m) with chamfered 40th St corners
    const shaftPts = [
      [-8.9, 9.2],
      [-8.9, -12.1],
      [-7.1, -14.5],
      [7.1, -14.5],
      [8.9, -12.1],
      [8.9, 9.2],
    ];
    addPolyExtrude(rad, shaftPts, 10.6, 57.4, radBlackFacadeMat, true);

    // Sculpted vertical jet-black fluted corner piers & Neo-Gothic gilded belt trim at setbacks
    for (const sx of [-7.0, -3.5, 0, 3.5, 7.0]) {
      addBox(rad, 0.62, 57.2, 0.45, 10.8, radBlackStoneMat, sx, -14.55);
    }
    for (const sz of [-10.5, -5.5, -0.5, 4.5]) {
      addBox(rad, 0.45, 57.2, 0.62, 10.8, radBlackStoneMat, -8.95, sz);
      addBox(rad, 0.45, 57.2, 0.62, 10.8, radBlackStoneMat, 8.95, sz);
    }
    // Dramatic chamfered 24k gilded terracotta setback cresting collar at 68.0m (|x| <= 8.98)!
    const shaftCornicePts = [
      [-8.98, 9.3],
      [-8.98, -12.18],
      [-7.18, -14.68],
      [7.18, -14.68],
      [8.98, -12.18],
      [8.98, 9.3],
    ];
    addPolyExtrude(rad, shaftCornicePts, 67.2, 1.55, radGoldMat, true);
    addPolyExtrude(rad, shaftCornicePts, 68.75, 1.05, radGoldMat, true);

    // 3. First Neo-Gothic Black-and-Gold Setback Tier (68.0m -> 80.5m, centered around z = -4.2)
    const cz = -4.2;
    addBox(rad, 15.2, 12.6, 15.4, 68.0, radBlackFacadeMat, 0, cz);
    // 4 soaring 24k gilded Neo-Gothic corner buttress pinnacles rising from 68m -> 82.8m!
    for (const sx of [-7.55, 7.55]) {
      for (const sz of [-7.65, 7.65]) {
        addBox(rad, 1.55, 13.0, 1.55, 68.0, radGoldMat, sx, cz + sz);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(1.12, 3.6, 4), radGoldMat);
        pin.rotation.y = Math.PI * 0.25;
        pin.position.set(sx, 81.0 + 1.8, cz + sz);
        rad.add(pin);
      }
    }
    // Gilded Gothic stepped coping & illuminated crown frieze at 80.5m
    addBox(rad, 15.6, 1.3, 15.8, 79.8, radGoldMat, 0, cz);
    addBox(rad, 13.8, 1.1, 14.0, 81.0, radCrownGlowMat, 0, cz);

    // 4. Second Neo-Gothic Gilded-Terracotta Arcade Crown Tier (80.5m -> 93.2m)
    addBox(rad, 12.4, 12.8, 12.4, 80.5, radBlackFacadeMat, 0, cz);
    // Illuminated warm-gold Gothic arched bays & fluted gilded pilasters on all 4 facades!
    for (let f = 0; f < 4; f++) {
      const fRot = (f * Math.PI) / 2;
      const fg = new THREE.Group();
      fg.position.set(0, 0, cz);
      fg.rotation.y = fRot;
      rad.add(fg);

      for (const px of [-4.2, -1.4, 1.4, 4.2]) {
        addBox(fg, 0.72, 13.2, 0.75, 80.8, radGoldMat, px, 6.28);
      }
      for (const bx of [-2.8, 0.0, 2.8]) {
        addBox(fg, 1.65, 8.6, 0.26, 82.2, radCrownGlowMat, bx, 6.18);
        const arch = new THREE.Mesh(makePointedArchGeo(0.95, 1.55, 0.32, 0.65), radGoldMat);
        arch.position.set(bx, 90.7, 6.32);
        fg.add(arch);
      }
    }
    // 4 dramatic upper 24k gilded corner Gothic spires (80.5m -> 97.6m)!
    for (const sx of [-6.15, 6.15]) {
      for (const sz of [-6.15, 6.15]) {
        addBox(rad, 1.42, 13.4, 1.42, 80.5, radGoldMat, sx, cz + sz);
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.98, 3.8, 4), radGoldMat);
        sp.rotation.y = Math.PI * 0.25;
        sp.position.set(sx, 93.9 + 1.9, cz + sz);
        rad.add(sp);
      }
    }
    addBox(rad, 12.8, 1.15, 12.8, 92.6, radGoldMat, 0, cz);

    // 5. Iconic Illuminated 24k Gold Gothic Lantern Pavilion reaching EXACT 103.0m!
    addBox(rad, 8.2, 6.6, 8.2, 93.2, radCrownGlowMat, 0, cz);
    // Gilded Gothic filigree rib cage enclosing the glowing gold lantern
    for (const sx of [-4.0, -1.6, 1.6, 4.0]) {
      addBox(rad, 0.58, 7.2, 8.65, 93.0, radGoldMat, sx, cz);
      addBox(rad, 8.65, 7.2, 0.58, 93.0, radGoldMat, 0, cz + sx);
    }
    addBox(rad, 8.8, 1.0, 8.8, 99.4, radGoldMat, 0, cz);
    // Stepped gilded Gothic roof crest & finial spire tip reaching exact 103.0m!
    const topPyramid = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.6, 4), radGoldMat);
    topPyramid.rotation.y = Math.PI * 0.25;
    topPyramid.position.set(0, 100.4 + 1.3, cz);
    rad.add(topPyramid);
    for (const sx of [-4.1, 4.1]) {
      for (const sz of [-4.1, 4.1]) {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(0.56, 2.6, 4), radGoldMat);
        fin.rotation.y = Math.PI * 0.25;
        fin.position.set(sx, 100.4 + 1.3, cz + sz);
        rad.add(fin);
      }
    }

    // 6. Ornate Gilded Gold-and-Black Arched West 40th Street Entrance Portal (facing Bryant Park, -Z!)
    const radPortal = placeGroundedPortal(rad, rot, 0, -14.9, Math.PI, 8.6, 7.6, {
      frameMat: radGoldMat,
      surroundMat: radBlackStoneMat,
      accentMat: radGoldMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.25,
      canopyY: 3.75,
    });
    // Signature gilded pointed Neo-Gothic arch hood & luminous golden fanlight above the 40th St portal!
    // Seated cleanly IN FRONT OF the portal's stepped black deco crown (z = 1.90) & lintel (z = 2.03)
    // so 100% of the glowing golden fanlight is brightly visible with zero occlusion or backface culling!
    const archBaseY = 7.56;
    const archHalfW = 3.22;
    const archH = 2.18;
    const hoodGlow = new THREE.Mesh(makePointedArchGeo(archHalfW, archH, 0, 0.16), radCrownGlowMat);
    hoodGlow.position.set(0, archBaseY, 2.00);
    hoodGlow.castShadow = false;
    radPortal.add(hoodGlow);
    const hoodArch = new THREE.Mesh(makePointedArchGeo(archHalfW, archH, 0.54, 1.04), radGoldMat);
    hoodArch.position.set(0, archBaseY, 1.76);
    radPortal.add(hoodArch);
    // Crisp 24k gilded Gothic fanlight tracery mullions & central rose medallion across the glowing arch
    for (const mx of [-1.45, 0, 1.45]) {
      const mh = mx === 0 ? archH * 0.94 : archH * 0.60;
      addBox(radPortal, 0.12, mh, 0.14, archBaseY, radGoldMat, mx, 2.12, 0, false);
    }
    const fanRose = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.08, 8, 16), radGoldMat);
    fanRose.position.set(0, archBaseY + archH * 0.52, 2.13);
    fanRose.castShadow = false;
    radPortal.add(fanRose);
  }

  // =========================================================================
  // 3. METROPOLITAN LIFE INSURANCE COMPANY TOWER (1 Madison Ave — 213.4m, 4 DCs!)
  //    Napoleon LeBrun's white Tuckahoe marble Venetian St. Mark's Campanile
  //    with 4 massive tower clock faces, arched belfry & eternal white beacon
  // =========================================================================
  {
    const rot = -0.497619;
    const met = placeAt(40.741276, -73.987358, rot);
    met.name = "Met_Life_Tower";
    met.userData = { heroBin: 1016741, heroName: "Metropolitan Life Insurance Company Tower" };

    const baseW = 25.4; // Strictly inside verified DoITT [-13.11, +13.20]
    const baseD = 21.4; // Strictly inside verified DoITT [-11.13, +10.96]
    const apronBot = getSlopeApronBot(met, rot, [
      [-baseW * 0.5, -baseD * 0.5],
      [baseW * 0.5, -baseD * 0.5],
      [-baseW * 0.5, baseD * 0.5],
      [baseW * 0.5, baseD * 0.5],
    ]);

    // 4 classic Venetian marble & bronze materials -> 4 DCs total!
    const metMarbleMat = createWeatheredStoneMaterial({
      color: 0xf6f2ea,
      roughness: 0.72,
      metalness: 0.04,
      weathering: 0.42,
      blockW: 1.65,
      blockH: 0.66,
      seed: 63.1,
    });

    const metFacadeMat = createWeatheredStoneMaterial({
      color: 0xf8f5ee,
      map: textures.archedTex,
      emissive: 0xffe4ad,
      emissiveMap: textures.archedEm,
      roughness: 0.74,
      metalness: 0.05,
      weathering: 0.44,
      metricTile: [21, 44],
      roofMat: metMarbleMat,
      nightEmissives,
      baseIntensity: 1.05,
      seed: 63.2,
    });

    const metGoldMat = createPatinaMetalMaterial({
      color: 0xe6be5c,
      roughness: 0.23,
      metalness: 0.86,
      patina: 0.04,
      patinaColor: 0x5c9684,
      envMapIntensity: 1.44,
      seed: 63.3,
    });

    const metGlowMat = createImperfectGlassMaterial({
      color: 0xfffbf0,
      emissive: 0xfff0cc,
      roughness: 0.14,
      metalness: 0.25,
      envMapIntensity: 1.25,
      paneW: 1.8,
      paneH: 2.6,
      rollerWave: 0.5,
      iridescence: 0.15,
      nightEmissives,
      dayBase: 0.26,
      baseIntensity: 2.65,
      seed: 63.4,
    });

    // 1. Rusticated White Tuckahoe Marble Base Loggia (apronBot -> 36.0m)
    addFoundationApron(met, baseW, baseD, 0, 0, apronBot, 0.05);
    addBox(met, baseW, 36.0 - apronBot, baseD, apronBot, metFacadeMat);
    // Classical corner marble quoins & projecting Venetian stringcourses
    for (const sx of [-baseW * 0.5 + 0.65, baseW * 0.5 - 0.65]) {
      for (const sz of [-baseD * 0.5 + 0.65, baseD * 0.5 - 0.65]) {
        addBox(met, 1.5, 36.0, 1.5, 0.0, metMarbleMat, sx, sz);
      }
    }
    addBox(met, baseW + 0.8, 1.4, baseD + 0.8, 11.2, metMarbleMat);
    addBox(met, baseW + 1.0, 1.8, baseD + 1.0, 34.8, metMarbleMat);

    // 2. Soaring White Tuckahoe Marble Campanile Shaft (36.0m -> 146.0m)
    const shaftW = 24.4;
    const shaftD = 20.4;
    addBox(met, shaftW, 110.0, shaftD, 36.0, metFacadeMat);
    // Sculpted vertical corner marble pilasters rising uninterrupted up the Campanile shaft
    for (const sx of [-shaftW * 0.5 + 0.7, shaftW * 0.5 - 0.7]) {
      for (const sz of [-shaftD * 0.5 + 0.7, shaftD * 0.5 - 0.7]) {
        addBox(met, 1.65, 110.0, 1.65, 36.0, metMarbleMat, sx, sz);
      }
    }
    // Horizontal Classical marble cornice bands framing the clock zone & belfry base
    addBox(met, shaftW + 0.9, 1.5, shaftD + 0.9, 98.5, metMarbleMat);
    addBox(met, shaftW + 0.9, 1.5, shaftD + 0.9, 118.2, metMarbleMat);

    // 3. FOUR MASSIVE GILDED-BRONZE & ILLUMINATED WHITE TOWER CLOCK FACES (y = 109.0m, 8.2m dia!)
    const clockY = 109.0;
    const clockR = 4.1;
    addTowerClockFace(met, 0, clockY, shaftD * 0.5 + 0.04, 0, clockR, metMarbleMat, metGoldMat, metGlowMat);
    addTowerClockFace(met, 0, clockY, -shaftD * 0.5 - 0.04, Math.PI, clockR, metMarbleMat, metGoldMat, metGlowMat);
    addTowerClockFace(met, shaftW * 0.5 + 0.04, clockY, 0, Math.PI * 0.5, clockR, metMarbleMat, metGoldMat, metGlowMat);
    addTowerClockFace(met, -shaftW * 0.5 - 0.04, clockY, 0, -Math.PI * 0.5, clockR, metMarbleMat, metGoldMat, metGlowMat);

    // 4. Venetian Arched White-Marble Loggia Belfry (146.0m -> 166.0m)
    addBox(met, shaftW + 1.5, 2.2, shaftD + 1.5, 145.5, metMarbleMat);
    addParapetRim(met, shaftW + 1.4, shaftD + 1.4, 147.6, 1.4, 0.7, metMarbleMat);

    // Recessed glowing belfry core surrounded by open Venetian semicircular marble arches!
    addBox(met, 19.6, 15.8, 16.0, 147.6, metMarbleMat);
    const belfryFaces = [
      { x: 0, z: 9.6, ry: 0, span: 19.6 },
      { x: 0, z: -9.6, ry: Math.PI, span: 19.6 },
      { x: 11.4, z: 0, ry: Math.PI * 0.5, span: 16.0 },
      { x: -11.4, z: 0, ry: -Math.PI * 0.5, span: 16.0 },
    ];
    for (const bf of belfryFaces) {
      const fg = new THREE.Group();
      fg.position.set(bf.x, 0, bf.z);
      fg.rotation.y = bf.ry;
      met.add(fg);

      const baySp = bf.span / 3.4;
      for (const bi of [-1, 0, 1]) {
        const bx = bi * baySp;
        const rArch = baySp * 0.36;
        // Luminous warm belfry interior recess
        addBox(fg, rArch * 1.8, 10.6, 0.25, 148.2, metGlowMat, bx, -0.55);
        // Venetian semicircular white-marble arch ring
        const arch = new THREE.Mesh(makeSemicircularArchGeo(rArch + 0.72, rArch, 1.15), metMarbleMat);
        arch.position.set(bx, 157.8, 0.0);
        arch.castShadow = true;
        fg.add(arch);
      }
      // Paired fluted Venetian marble loggia piers
      for (const bi of [-1.5, -0.5, 0.5, 1.5]) {
        addCyl(fg, 0.46, 0.54, 10.4, 10, 147.6, metMarbleMat, bi * baySp, 0.12);
      }
      addBox(fg, bf.span + 1.2, 1.8, 1.3, 161.2, metMarbleMat, 0, 0.05);
    }
    // Overhanging bracketed Venetian upper cornice & sky-balcony balustrade (163.0m -> 166.2m)
    addBox(met, shaftW + 1.6, 2.2, shaftD + 1.6, 163.0, metMarbleMat);
    addParapetRim(met, shaftW + 1.4, shaftD + 1.4, 165.1, 1.35, 0.72, metMarbleMat);

    // 5. Steep Venetian Pyramidal Gilded-Copper & White-Marble Spire (166.0m -> 195.0m)
    const spireBotW = 20.6,
      spireBotD = 17.2;
    const spireTopW = 6.8,
      spireTopD = 6.0;
    const spireBotPts = [
      [-spireBotW * 0.5, 165.8, -spireBotD * 0.5],
      [-spireBotW * 0.5, 165.8, spireBotD * 0.5],
      [spireBotW * 0.5, 165.8, spireBotD * 0.5],
      [spireBotW * 0.5, 165.8, -spireBotD * 0.5],
    ];
    const spireTopPts = [
      [-spireTopW * 0.5, 194.8, -spireTopD * 0.5],
      [-spireTopW * 0.5, 194.8, spireTopD * 0.5],
      [spireTopW * 0.5, 194.8, spireTopD * 0.5],
      [spireTopW * 0.5, 194.8, -spireTopD * 0.5],
    ];
    addLoftedPrism(met, spireBotPts, spireTopPts, metMarbleMat, true, null, true);

    // 4 gleaming gilded-copper pyramid hip ribs + gilded dormer collar belts!
    for (let i = 0; i < 4; i++) {
      addRibStrut(met, spireBotPts[i], spireTopPts[i], 0.72, 0.72, metGoldMat, false);
    }
    addBox(met, 16.4, 0.75, 13.8, 174.0, metGoldMat);
    addBox(met, 11.8, 0.72, 10.0, 184.0, metGoldMat);

    // 6. Open Octagonal White-Marble Cupola Lantern & Eternal Glowing White Beacon -> EXACT 213.4m!
    addCyl(met, 3.8, 4.1, 1.4, 8, 194.6, metMarbleMat);
    addCyl(met, 2.25, 2.25, 8.2, 16, 195.8, metGlowMat); // Glowing white eternal lantern core
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addCyl(met, 0.34, 0.38, 8.4, 8, 195.8, metMarbleMat, Math.cos(a) * 3.25, Math.sin(a) * 3.25);
    }
    addCyl(met, 3.7, 3.7, 1.0, 8, 204.0, metMarbleMat);
    // Steep gilded-bronze cupola dome (205.0m -> 208.6m)
    addCyl(met, 1.35, 3.4, 3.6, 12, 205.0, metGoldMat);
    // Iconic Eternal Light Glowing White Glass Beacon Sphere & Finial reaching EXACT 213.4m!
    const beaconSphere = new THREE.Mesh(new THREE.SphereGeometry(1.42, 14, 12), metGlowMat);
    beaconSphere.position.set(0, 209.8, 0);
    beaconSphere.castShadow = false;
    met.add(beaconSphere);
    addCyl(met, 0.14, 0.42, 2.3, 8, 211.1, metGoldMat); // 211.1 + 2.3 = exact 213.4m!

    // 7. Grand Madison Avenue (-X, facing Madison Square Park!) & 24th Street (-Z) Marble Portals
    const madPortal = placeGroundedPortal(met, rot, -baseW * 0.5, 0, -Math.PI * 0.5, 9.6, 8.6, {
      frameMat: metGoldMat,
      surroundMat: metMarbleMat,
      accentMat: metGoldMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.45,
      canopyY: 3.9,
    });
    const madArch = new THREE.Mesh(makeSemicircularArchGeo(3.6, 2.7, 1.3), metMarbleMat);
    madArch.position.set(0, 8.4, 0.9);
    madPortal.add(madArch);

    // Classic Venetian recessed marble arched doorway on East 24th Street (-Z, stays cleanly inside sidewalk!)
    const met24Y = sampleLocalGroundY(met.position, met.position.y, rot, 0, -baseD * 0.5, true);
    addClassicalMonumentSteps(met, 0, -baseD * 0.5, Math.PI, 8.2, 2, 0.38, 0.16, {
      stoneMat: metMarbleMat,
      portalMat: metMarbleMat,
      bronzeMat: metGoldMat,
      baseY: met24Y,
      cheekWidth: 0.9,
      landingDepth: 0.55,
      portalZ: 0.0,
      portalCount: 1,
      portalWidth: 4.4,
      portalHeight: 5.2,
      archStyle: "semicircular",
    });
  }

  // =========================================================================
  // 4. NEW YORK LIFE BUILDING (51 Madison Ave — Exact 187.5m, 4 DCs!)
  //    Cass Gilbert's monumental Indiana limestone Gothic-Art-Deco full-block
  //    setback palace crowned by its gleaming 24k gilded octagonal pyramid spire
  // =========================================================================
  {
    const rot = -0.507298;
    const nyl = placeAt(40.742754, -73.985584, rot);
    nyl.name = "New_York_Life_Building";
    nyl.userData = { heroBin: 1016880, heroName: "New York Life Building" };

    const fullW = 124.6; // Strictly inside verified DoITT [-62.88, +62.88]
    const fullD = 58.4; // Strictly inside verified DoITT [-29.75, +29.64]
    const apronBot = getSlopeApronBot(nyl, rot, [
      [-fullW * 0.5, -fullD * 0.5],
      [fullW * 0.5, -fullD * 0.5],
      [-fullW * 0.5, fullD * 0.5],
      [fullW * 0.5, fullD * 0.5],
    ]);

    // 4 Cass Gilbert materials -> 4 DCs total!
    const nylLimestoneMat = createWeatheredStoneMaterial({
      color: 0xeae1ce,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.54,
      blockW: 1.8,
      blockH: 0.70,
      seed: 64.1,
    });

    const nylTex = makeFacadeTexture({
      bg: "#e6dcc8",
      win: "#28394a",
      winDeep: "#14202c",
      mullion: "#d8ccb6",
      sill: "#f3ebdc",
      cols: 10,
      rows: 16,
      winW: 0.48,
      winH: 0.64,
      verticalRibs: true,
      ribWidth: 0.22,
      arched: "pointed",
      seedOffset: 64,
    });
    const nylEm = makeFacadeTexture({
      lit: "#ffe19e",
      cols: 10,
      rows: 16,
      winW: 0.48,
      winH: 0.64,
      arched: "pointed",
      isEmissive: true,
      seedOffset: 64,
    });
    const nylPbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winW: 0.48,
      winH: 0.64,
      arched: true,
      matRough: 0.78,
      matMetal: 0.05,
      winRough: 0.10,
      winMetal: 0.56,
    });
    const nylFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: nylTex,
      emissive: 0xffe2a2,
      emissiveMap: nylEm,
      roughnessMap: nylPbr,
      metalnessMap: nylPbr,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.56,
      metricTile: [26, 56],
      roofMat: nylLimestoneMat,
      nightEmissives,
      baseIntensity: 1.08,
      seed: 64.2,
    });

    const nylGoldSpireMat = createPatinaMetalMaterial({
      color: 0xf0c550,
      emissive: 0xeba834,
      roughness: 0.20,
      metalness: 0.88,
      patina: 0.0,
      envMapIntensity: 1.56,
      nightEmissives,
      dayBase: 0.05,
      baseIntensity: 0.65,
      seed: 64.3,
    });

    const nylBronzeMat = createPatinaMetalMaterial({
      color: 0x483b2c,
      roughness: 0.28,
      metalness: 0.80,
      patina: 0.12,
      patinaColor: 0x4f7868,
      envMapIntensity: 1.32,
      seed: 64.4,
    });

    // 1. Monumental 5-Story Indiana Limestone Full-Block Base (apronBot -> 23.5m)
    addFoundationApron(nyl, fullW, fullD, 0, 0, apronBot, 0.05);
    addBox(nyl, fullW, 23.5 - apronBot, fullD, apronBot, nylFacadeMat);
    addBox(nyl, fullW + 0.9, 1.35, fullD + 0.9, 22.4, nylLimestoneMat);
    addParapetRim(nyl, fullW + 0.5, fullD + 0.5, 23.5, 1.65, 1.15, nylLimestoneMat);

    // 2. Lower Gothic-Art-Deco Setback Palace Block (23.5m -> 60.0m)
    addBox(nyl, 113.0, 36.5, 46.8, 23.5, nylFacadeMat);
    addBox(nyl, 118.4, 30.5, 36.4, 23.5, nylFacadeMat); // Stepped avenue shoulder wings
    addParapetRim(nyl, 113.4, 47.2, 59.8, 1.75, 1.1, nylLimestoneMat);
    addParapetRim(nyl, 118.8, 36.8, 53.8, 1.5, 1.0, nylLimestoneMat);

    // 3. Mid Monumental Setback Shaft (60.0m -> 115.0m) with stepped shoulder wings
    addBox(nyl, 70.0, 55.0, 35.6, 60.0, nylFacadeMat);
    addBox(nyl, 92.0, 24.5, 26.8, 60.0, nylFacadeMat); // Stepped Gothic shoulders -> 84.5m
    addParapetRim(nyl, 92.4, 27.2, 84.3, 1.6, 1.0, nylLimestoneMat);
    addParapetRim(nyl, 70.4, 36.0, 114.8, 1.8, 1.1, nylLimestoneMat);

    // 4. Upper Square Gothic Tower (115.0m -> 148.0m) + 4 Corner Turret Pinnacles!
    addBox(nyl, 33.4, 33.2, 34.0, 115.0, nylFacadeMat);
    // Vertical Gothic limestone buttress piers framing the upper tower
    for (const sx of [-11.0, -5.5, 0, 5.5, 11.0]) {
      addBox(nyl, 1.05, 33.4, 34.8, 115.0, nylLimestoneMat, sx, 0);
    }
    for (const sz of [-11.0, -5.5, 0, 5.5, 11.0]) {
      addBox(nyl, 34.2, 33.4, 1.05, 115.0, nylLimestoneMat, 0, sz);
    }
    addParapetRim(nyl, 34.2, 34.8, 147.8, 2.0, 1.15, nylLimestoneMat);

    // 4 unmistakable corner Gothic turret towers capped with gilded mini-pyramids (matching OSM h=152.5m!)
    for (const sx of [-14.2, 14.2]) {
      for (const sz of [-14.5, 14.5]) {
        addBox(nyl, 4.6, 36.5, 4.6, 114.8, nylLimestoneMat, sx, sz);
        const miniSpire = new THREE.Mesh(new THREE.ConeGeometry(3.15, 5.2, 4), nylGoldSpireMat);
        miniSpire.rotation.y = Math.PI * 0.25;
        miniSpire.position.set(sx, 151.2 + 2.6, sz);
        miniSpire.castShadow = true;
        nyl.add(miniSpire);
      }
    }

    // 5. UNMISTAKABLE GLEAMING 24K GILDED-GOLD OCTAGONAL PYRAMIDAL ROOF SPIRE (148.0m -> 187.5m!)
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 15.0, 4.8, 8), nylLimestoneMat);
    drum.rotation.y = Math.PI / 8;
    drum.position.set(0, 148.0 + 2.4, 0);
    drum.castShadow = true;
    nyl.add(drum);

    // 8 Gothic limestone gable crockets encircling the base of the gilded pyramid
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const gab = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.2, 4), nylLimestoneMat);
      gab.position.set(Math.cos(a) * 13.6, 152.6 + 1.8, Math.sin(a) * 13.6);
      nyl.add(gab);
    }

    // Steep gleaming 24k gilded-gold octagonal pyramidal roof (152.6m -> 183.6m)
    const goldPyramid = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 13.7, 31.0, 8), nylGoldSpireMat);
    goldPyramid.rotation.y = Math.PI / 8;
    goldPyramid.position.set(0, 152.6 + 15.5, 0);
    goldPyramid.castShadow = true;
    nyl.add(goldPyramid);

    // 8 crisp gilded-gold hip ribs + 6 stepped horizontal gold-tile relief courses ascending the spire!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      addRibStrut(
        nyl,
        [Math.cos(a) * 13.75, 152.6, Math.sin(a) * 13.75],
        [Math.cos(a) * 0.98, 183.5, Math.sin(a) * 0.98],
        0.58,
        0.58,
        nylGoldSpireMat,
        false
      );
    }
    for (let s = 1; s <= 6; s++) {
      const f = s / 7;
      const ry = 152.6 + f * 30.8;
      const rBand = 13.7 * (1.0 - f) + 0.95 * f + 0.24;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(rBand * 0.98, rBand, 0.52, 8), nylGoldSpireMat);
      ring.rotation.y = Math.PI / 8;
      ring.position.set(0, ry, 0);
      nyl.add(ring);
    }
    // Golden octagonal pinnacle lantern finial reaching EXACT 187.5m!
    addCyl(nyl, 0.22, 1.05, 3.9, 8, 183.6, nylGoldSpireMat); // 183.6 + 3.9 = exact 187.5m!

    // 6. Madison Avenue (-X, facing Madison Square Park!) Triple-Arched Monumental Bronze Lobby Portals
    const madY = sampleLocalGroundY(nyl.position, nyl.position.y, rot, -fullW * 0.5, 0, true);
    addClassicalMonumentSteps(nyl, -fullW * 0.5, 0, -Math.PI * 0.5, 29.0, 3, 0.44, 0.18, {
      stoneMat: nylLimestoneMat,
      portalMat: nylLimestoneMat,
      bronzeMat: nylBronzeMat,
      baseY: madY,
      cheekWidth: 1.15,
      landingDepth: 1.2,
      portalZ: 0.0,
      portalCount: 3,
      portalSpacing: 9.2,
      portalWidth: 4.8,
      portalHeight: 6.2,
      archStyle: "pointed",
    });

    // Park Avenue South (+X) Grand Bronze & Limestone Lobby Portal
    const parkY = sampleLocalGroundY(nyl.position, nyl.position.y, rot, fullW * 0.5, 0, true);
    addClassicalMonumentSteps(nyl, fullW * 0.5, 0, Math.PI * 0.5, 22.0, 3, 0.44, 0.18, {
      stoneMat: nylLimestoneMat,
      portalMat: nylLimestoneMat,
      bronzeMat: nylBronzeMat,
      baseY: parkY,
      cheekWidth: 1.05,
      landingDepth: 1.1,
      portalZ: 0.0,
      portalCount: 3,
      portalSpacing: 7.2,
      portalWidth: 4.2,
      portalHeight: 5.6,
      archStyle: "pointed",
    });
  }

  // =========================================================================
  // 5. ONE MADISON (23 E 22nd St — Exact 189.3m, 3 DCs!)
  //    Ultra-slender pencil-thin dark-bronze & mirror-glass residential tower
  //    with asymmetric protruding cantilevered glass-cube pod volumes
  // =========================================================================
  {
    const rot = -0.504898;
    const om = placeAt(40.740518, -73.988108, rot);
    om.name = "One_Madison";
    om.userData = { heroBin: 1087769, heroName: "One Madison" };

    // Exact L-shaped verified DoITT lot (keeps SW neighbor 1016280 at x < 1.3, z > 7.4 100% clear!)
    const lLotPts = [
      [-13.8, -24.1],
      [8.6, -24.1],
      [8.6, 6.8],
      [11.2, 6.8],
      [11.2, 35.2],
      [1.6, 35.2],
      [1.6, 7.0],
      [-13.8, 7.0],
    ];
    const apronBot = getSlopeApronBot(om, rot, [
      [-13.8, -24.1],
      [8.6, -24.1],
      [11.2, 35.2],
      [1.6, 35.2],
    ]);

    // 3 ultra-sleek modern residential materials -> 3 DCs total!
    const omBronzeMat = createPatinaMetalMaterial({
      color: 0x352f29,
      roughness: 0.26,
      metalness: 0.82,
      patina: 0.0,
      envMapIntensity: 1.38,
      seed: 65.1,
    });

    const omDarkTex = makeFacadeTexture({
      bg: "#262b34",
      win: "#223446",
      winDeep: "#101a26",
      mullion: "#3a3530",
      sill: "#3c3732",
      spandrelTint: "#20232a",
      cols: 8,
      rows: 16,
      winH: 0.74,
      horizontalRibbon: true,
      seedOffset: 65,
    });
    const omDarkEm = makeFacadeTexture({
      lit: "#ffdf9e",
      cols: 8,
      rows: 16,
      winH: 0.74,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 65,
    });
    const omDarkPbr = makeFacadePbrMap({
      cols: 8,
      rows: 16,
      winH: 0.74,
      horizontalRibbon: true,
      matRough: 0.30,
      matMetal: 0.78,
      winRough: 0.06,
      winMetal: 0.68,
    });
    const omDarkGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: omDarkTex,
      emissive: 0xffdf9e,
      emissiveMap: omDarkEm,
      roughnessMap: omDarkPbr,
      metalnessMap: omDarkPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.76,
      paneW: 2.0,
      paneH: 3.5,
      rollerWave: 1.12,
      iridescence: 0.44,
      metricTile: [16, 56],
      roofMat: omBronzeMat,
      nightEmissives,
      baseIntensity: 1.05,
      seed: 65.2,
    });

    const omPodTex = makeFacadeTexture({
      bg: "#7fa6b4",
      win: "#5b89a0",
      winDeep: "#2c4c62",
      mullion: "#44403c",
      sill: "#4c4642",
      spandrelTint: "#3c4c58",
      cols: 6,
      rows: 12,
      winH: 0.80,
      horizontalRibbon: true,
      seedOffset: 66,
    });
    const omPodEm = makeFacadeTexture({
      lit: "#ffe8b4",
      cols: 6,
      rows: 12,
      winH: 0.80,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 66,
    });
    const omPodPbr = makeFacadePbrMap({
      cols: 6,
      rows: 12,
      winH: 0.80,
      horizontalRibbon: true,
      matRough: 0.26,
      matMetal: 0.76,
      winRough: 0.05,
      winMetal: 0.66,
    });
    const omPodGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: omPodTex,
      emissive: 0xffe6ad,
      emissiveMap: omPodEm,
      roughnessMap: omPodPbr,
      metalnessMap: omPodPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.82,
      paneW: 2.3,
      paneH: 3.5,
      rollerWave: 1.05,
      iridescence: 0.50,
      metricTile: [14, 42],
      roofMat: omBronzeMat,
      nightEmissives,
      baseIntensity: 1.28,
      seed: 65.3,
    });

    // 1. L-Shaped Dark-Bronze & Smoked-Glass Podium + Exact L-Shaped Foundation Apron
    addFoundationShapeApron(om, lLotPts, 0.18, 0, 0, apronBot, 0.05);
    addPolyExtrude(om, lLotPts, apronBot, 21.5 - apronBot, omDarkGlassMat, true);
    // Slightly higher 22nd-St gallery wing (matching OSM h=26m on south leg!)
    addBox(om, 9.6, 4.5, 28.2, 21.5, omDarkGlassMat, 6.4, 21.0);
    addParapetRim(om, 9.8, 28.4, 25.8, 0.85, 0.45, omBronzeMat, 6.4, 21.0);
    addBox(om, 22.6, 0.65, 31.2, 21.2, omBronzeMat, -2.6, -8.5);

    // 2. Ultra-Slender Pencil-Thin Dark-Bronze & Mirror-Glass Shaft (0 -> 189.3m!)
    //    Exact OSM shaft: 14.4m x 15.6m centered at (tx = -6.2, tz = -11.6)
    const tx = -6.2;
    const tz = -11.6;
    const shaftW = 14.4;
    const shaftD = 15.6;
    addBox(om, shaftW, 186.5, shaftD, 0.0, omDarkGlassMat, tx, tz);
    // Crisp dark-bronze vertical corner fins & slender horizontal mechanical belt frames
    for (const sx of [-shaftW * 0.5, shaftW * 0.5]) {
      for (const sz of [-shaftD * 0.5, shaftD * 0.5]) {
        addBox(om, 0.52, 187.0, 0.52, 0.0, omBronzeMat, tx + sx, tz + sz);
      }
    }
    for (let yBelt = 24; yBelt <= 178; yBelt += 22) {
      addBox(om, shaftW + 0.35, 0.55, shaftD + 0.35, yBelt, omBronzeMat, tx, tz);
    }

    // 3. SIX ASYMMETRIC PROTRUDING CANTILEVERED GLASS-CUBE POD VOLUMES
    //    (Every pod strictly inside verified DoITT North lot x:[-13.6,+8.2], z:[-23.6,+6.4]!)
    const pods = [
      // [xMin, xMax, zMin, zMax, yBot, yTop]
      [-10.2, 4.4, -22.2, -5.8, 27.0, 44.5], // Lower NE cantilevered glass cube
      [-8.4, 5.8, -14.8, 1.4, 51.0, 69.5], // Mid-lower SE cantilevered glass cube
      [-13.5, 3.6, -23.2, -7.4, 76.0, 95.0], // Mid NW park-facing cantilevered cube
      [-7.2, 6.8, -18.6, -2.2, 103.0, 123.5], // Upper-mid bold East cantilever cube
      [-10.4, 4.8, -14.6, 2.2, 130.5, 149.5], // Upper SE cantilevered glass cube
      [-12.0, 5.0, -22.8, -5.8, 156.5, 175.5], // High Sky-Penthouse NE cantilevered cube
    ];
    for (const [x0, x1, z0, z1, y0, y1] of pods) {
      const pw = x1 - x0;
      const pd = z1 - z0;
      const ph = y1 - y0;
      const pcx = (x0 + x1) * 0.5;
      const pcz = (z0 + z1) * 0.5;

      // Crisp luminous silver-aqua glass cube pod
      addBox(om, pw, ph, pd, y0, omPodGlassMat, pcx, pcz);
      // Sleek dark-bronze top & bottom cantilevered fascia slabs + slender corner framing
      addBox(om, pw + 0.36, 0.58, pd + 0.36, y0 - 0.15, omBronzeMat, pcx, pcz);
      addBox(om, pw + 0.36, 0.62, pd + 0.36, y1 - 0.35, omBronzeMat, pcx, pcz);
      for (const sx of [x0, x1]) {
        for (const sz of [z0, z1]) {
          addBox(om, 0.34, ph + 0.3, 0.34, y0 - 0.1, omBronzeMat, sx, sz);
        }
      }
    }

    // 4. Sleek Glass-and-Bronze Penthouse Crown reaching EXACT 189.3m!
    addParapetRim(om, shaftW + 0.4, shaftD + 0.4, 186.2, 1.2, 0.5, omBronzeMat, tx, tz);
    addBox(om, 11.4, 2.8, 12.2, 186.5, omBronzeMat, tx, tz); // 186.5 + 2.8 = exact 189.3m!

    // 5. Sleek Modern 23 E 22nd St (+Z) & 23rd St / Madison Sq Park (-Z) Entrances
    placeGroundedPortal(om, rot, 6.4, 35.0, 0, 7.6, 7.2, {
      frameMat: omBronzeMat,
      surroundMat: omBronzeMat,
      accentMat: omBronzeMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 1.25,
      canopyY: 3.7,
    });
    placeGroundedPortal(om, rot, -3.2, -24.0, Math.PI, 8.8, 7.6, {
      frameMat: omBronzeMat,
      surroundMat: omBronzeMat,
      accentMat: omBronzeMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 1.25,
      canopyY: 3.8,
    });
  }

  // =========================================================================
  // 6A. CHANIN BUILDING (122 E 42nd St — Exact 197.8m, 4 DCs!)
  //     Sloan & Robertson's iconic Art Deco buff-brick & terracotta stepped
  //     skyscraper with illuminated crown buttress arcade & 42nd St bronze marquee
  // =========================================================================
  {
    const rot = -0.507115;
    const chanin = placeAt(40.751219, -73.976687, rot);
    chanin.name = "Chanin_Building";
    chanin.userData = { heroBin: 1036152, heroName: "Chanin Building" };

    // Exact L-shaped verified DoITT lot (keeps NW neighbor 1036154 at x < -14.3, z < -5.6 100% clear!)
    const basePts = [
      [-14.1, -32.4],
      [22.6, -32.4],
      [22.6, 26.5],
      [-29.7, 26.5],
      [-29.7, -5.2],
      [-14.1, -5.2],
    ];
    const apronBot = getSlopeApronBot(chanin, rot, [
      [-14.1, -32.4],
      [22.6, -32.4],
      [22.6, 26.5],
      [-29.7, 26.5],
    ]);

    // 4 Art Deco terracotta & bronze materials -> 4 DCs total!
    const chaninTrimMat = createWeatheredStoneMaterial({
      color: 0xe3caa0,
      roughness: 0.74,
      metalness: 0.04,
      weathering: 0.50,
      blockW: 1.45,
      blockH: 0.62,
      seed: 66.1,
    });

    const chaninTex = makeFacadeTexture({
      bg: "#d4b48a",
      win: "#263646",
      winDeep: "#141f2a",
      mullion: "#e3ca9f",
      sill: "#eddab7",
      cols: 10,
      rows: 16,
      winW: 0.50,
      winH: 0.64,
      verticalRibs: true,
      ribWidth: 0.22,
      terracottaFins: { color: "#e1c598", finWidth: 0.14, shadowAlpha: 0.34 },
      seedOffset: 67,
    });
    const chaninEm = makeFacadeTexture({
      lit: "#ffe09a",
      cols: 10,
      rows: 16,
      winW: 0.50,
      winH: 0.64,
      terracottaFins: { finWidth: 0.14 },
      isEmissive: true,
      seedOffset: 67,
    });
    const chaninPbr = makeFacadePbrMap({
      cols: 10,
      rows: 16,
      winW: 0.50,
      winH: 0.64,
      terracottaFins: { finWidth: 0.14 },
      matRough: 0.78,
      matMetal: 0.05,
      winRough: 0.10,
      winMetal: 0.56,
    });
    const chaninFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: chaninTex,
      emissive: 0xffdf99,
      emissiveMap: chaninEm,
      roughnessMap: chaninPbr,
      metalnessMap: chaninPbr,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.56,
      metricTile: [24, 56],
      roofMat: chaninTrimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 66.2,
    });

    const chaninBronzeMat = createPatinaMetalMaterial({
      color: 0x4b3c2a,
      roughness: 0.26,
      metalness: 0.82,
      patina: 0.10,
      patinaColor: 0x4e7666,
      envMapIntensity: 1.35,
      seed: 66.3,
    });

    const chaninCrownGlowMat = createImperfectGlassMaterial({
      color: 0xffe2a2,
      emissive: 0xffb13c,
      roughness: 0.14,
      metalness: 0.34,
      envMapIntensity: 1.30,
      paneW: 1.8,
      paneH: 3.2,
      rollerWave: 0.60,
      iridescence: 0.20,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.35,
      seed: 66.4,
    });

    // 1. 4-Story L-Shaped Art Deco Base & Iconic Bronze-Relief Botanical Frieze Band (apronBot -> 20.5m)
    addFoundationShapeApron(chanin, basePts, 0.20, 0, 0, apronBot, 0.05);
    addPolyExtrude(chanin, basePts, apronBot, 20.5 - apronBot, chaninFacadeMat, true);
    // Signature sculpted bronze & terracotta Art Deco bas-relief frieze wrapping the 4th floor!
    addBox(chanin, 37.2, 2.4, 0.55, 16.0, chaninBronzeMat, 4.25, -32.35);
    addBox(chanin, 0.55, 2.4, 59.3, 16.0, chaninBronzeMat, 22.55, -2.95);
    addBox(chanin, 52.7, 2.4, 0.55, 16.0, chaninBronzeMat, -3.55, 26.45);
    addBox(chanin, 37.4, 0.9, 0.75, 19.6, chaninTrimMat, 4.25, -32.35);
    addBox(chanin, 0.75, 0.9, 59.5, 19.6, chaninTrimMat, 22.55, -2.95);

    // 2. Stepped Art Deco Buff-Brick & Terracotta Lower Setbacks (20.5m -> 54m -> 68m -> 106m)
    //    Matching verified OSM stepping around the exact L-lot!
    addBox(chanin, 35.8, 33.5, 57.6, 20.5, chaninFacadeMat, 4.3, -2.9); // East/North main podium -> 54m
    addBox(chanin, 15.8, 33.5, 20.0, 20.5, chaninFacadeMat, -21.5, 16.0); // SW wing -> 54m
    addBox(chanin, 15.8, 5.0, 11.2, 20.5, chaninFacadeMat, -21.5, 0.5); // Low W court connector -> 25.5m
    addParapetRim(chanin, 36.0, 57.8, 53.8, 1.4, 0.85, chaninTrimMat, 4.3, -2.9);
    addParapetRim(chanin, 16.0, 20.2, 53.8, 1.4, 0.85, chaninTrimMat, -21.5, 16.0);

    // Tier 2 (54m -> 68m)
    addBox(chanin, 29.0, 14.0, 52.4, 54.0, chaninFacadeMat, 4.5, -2.2);
    addBox(chanin, 12.6, 14.0, 11.4, 54.0, chaninFacadeMat, -16.1, 18.5);
    addParapetRim(chanin, 29.2, 52.6, 67.8, 1.4, 0.8, chaninTrimMat, 4.5, -2.2);

    // Tier 3 Art Deco Stepped Buttress Shoulders (68m -> 86m / 104m)
    addBox(chanin, 20.2, 18.0, 45.4, 68.0, chaninFacadeMat, 5.9, -3.1); // -> 86m
    addParapetRim(chanin, 20.4, 45.6, 85.8, 1.4, 0.75, chaninTrimMat, 5.9, -3.1);
    addBox(chanin, 18.4, 36.0, 9.0, 68.0, chaninFacadeMat, -13.2, 11.8); // West wing -> 104m
    addParapetRim(chanin, 18.6, 9.2, 103.8, 1.3, 0.75, chaninTrimMat, -13.2, 11.8);
    addBox(chanin, 3.0, 34.0, 30.4, 68.0, chaninFacadeMat, 14.8, -2.1); // East Lexington wing -> 102m
    addParapetRim(chanin, 3.2, 30.6, 101.8, 1.2, 0.6, chaninTrimMat, 14.8, -2.1);

    // 3. Soaring Art Deco Main Slab Tower (86.0m -> 178.0m, exact OSM shaft x:[-4.0,+13.6], z:[-22.8,+18.8])
    const tx = 4.8;
    const tz = -2.0;
    const towerW = 17.6;
    const towerD = 41.6;
    addBox(chanin, towerW, 92.0, towerD, 86.0, chaninFacadeMat, tx, tz);
    // Vertical sculpted buff-terracotta Art Deco piers rising up the main slab
    for (const sz of [-16.0, -8.0, 0.0, 8.0, 16.0]) {
      addBox(chanin, towerW + 0.65, 92.2, 0.92, 86.0, chaninTrimMat, tx, tz + sz);
    }
    for (const sx of [-5.2, 0.0, 5.2]) {
      addBox(chanin, 0.92, 92.2, towerD + 0.65, 86.0, chaninTrimMat, tx + sx, tz);
    }
    // Bold terracotta transition cornice collar at 178.0m
    addBox(chanin, towerW + 1.1, 1.8, towerD + 1.1, 177.2, chaninTrimMat, tx, tz);

    // 4. ICONIC ILLUMINATED ART DECO CROWN BUTTRESS ARCADE (178.0m -> 197.8m!)
    const crownW = 14.2;
    const crownD = 38.0;
    addBox(chanin, crownW, 14.2, crownD, 178.5, chaninTrimMat, tx, tz);
    // Glowing amber-gold recessed arcade walls on all 4 crown faces!
    addBox(chanin, crownW + 0.16, 11.4, crownD - 3.6, 179.4, chaninCrownGlowMat, tx, tz);
    addBox(chanin, crownW - 3.6, 11.4, crownD + 0.16, 179.4, chaninCrownGlowMat, tx, tz);

    // Deeply sculpted projecting Art Deco terracotta flying-buttress fins framing the glowing alcoves!
    const zButtressCount = 11;
    for (let i = 0; i < zButtressCount; i++) {
      const bz = tz - crownD * 0.48 + (i / (zButtressCount - 1)) * (crownD * 0.96);
      // Lower thicker buttress base + upper fin + stepped Art Deco pinnacle cap
      addBox(chanin, crownW + 3.2, 6.2, 0.92, 178.5, chaninTrimMat, tx, bz);
      addBox(chanin, crownW + 2.2, 7.6, 0.72, 184.7, chaninTrimMat, tx, bz);
      addBox(chanin, crownW + 1.5, 1.6, 0.56, 192.3, chaninTrimMat, tx, bz);
    }
    const xButtressCount = 5;
    for (let i = 0; i < xButtressCount; i++) {
      const bx = tx - crownW * 0.44 + (i / (xButtressCount - 1)) * (crownW * 0.88);
      addBox(chanin, 0.92, 6.2, crownD + 3.0, 178.5, chaninTrimMat, bx, tz);
      addBox(chanin, 0.72, 7.6, crownD + 2.0, 184.7, chaninTrimMat, bx, tz);
      addBox(chanin, 0.56, 1.6, crownD + 1.4, 192.3, chaninTrimMat, bx, tz);
    }
    // Continuous Art Deco crown parapet rim & stepped glowing penthouse reaching EXACT 197.8m!
    addParapetRim(chanin, crownW + 1.2, crownD + 1.2, 191.8, 1.45, 0.82, chaninTrimMat, tx, tz);
    addBox(chanin, 8.8, 4.8, 12.6, 192.8, chaninTrimMat, tx, tz - 7.0);
    addBox(chanin, 9.0, 2.6, 10.0, 193.6, chaninCrownGlowMat, tx, tz - 7.0);
    for (const bz of [-11.5, -9.0, -6.5, -4.0, -1.5]) {
      addBox(chanin, 9.4, 5.0, 0.65, 192.8, chaninTrimMat, tx, tz + bz); // 192.8 + 5.0 = exact 197.8m!
    }

    // 5. Iconic Bronze-Relief 42nd Street (-Z) & Lexington Avenue (+X) Art Deco Marquee Portals
    const ch42 = placeGroundedPortal(chanin, rot, 4.6, -32.35, Math.PI, 12.8, 9.6, {
      frameMat: chaninBronzeMat,
      surroundMat: chaninTrimMat,
      accentMat: chaninBronzeMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 1.8,
      canopyY: 4.1,
    });
    // Sculpted bronze Art Deco fluted crown frieze above the 42nd St marquee
    for (const fx of [-4.2, -2.1, 0, 2.1, 4.2]) {
      addTintedBox(ch42, 0.24, 4.6, 0.42, 4.8, chaninBronzeMat, fx, 1.42, null, false);
    }

    placeGroundedPortal(chanin, rot, 22.55, -2.8, Math.PI * 0.5, 11.2, 9.0, {
      frameMat: chaninBronzeMat,
      surroundMat: chaninTrimMat,
      accentMat: chaninBronzeMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.6,
      canopyY: 3.95,
    });
  }

  // =========================================================================
  // 6B. DAILY NEWS BUILDING (220 E 42nd St — Exact 145.1m, 4 DCs!)
  //     Raymond Hood's iconic striped vertical white-brick piers & deep
  //     terracotta-red recessed spandrels Art Deco slab + carved granite 42nd St portal
  // =========================================================================
  {
    const rot = -0.506912;
    const dn = placeAt(40.749757, -73.973165, rot);
    dn.name = "Daily_News_Building";
    dn.userData = { heroBin: 1037546, heroName: "Daily News Building" };

    // Exact DoITT footprint polygon (honors NE corner notches along 42nd St & 2nd Ave!)
    const dnLotPts = [
      [-48.2, -29.2],
      [40.0, -29.2],
      [40.0, -18.5],
      [47.1, -18.5],
      [47.1, -0.8],
      [50.8, -0.8],
      [50.8, 28.6],
      [-48.2, 28.6],
    ];
    const apronBot = getSlopeApronBot(dn, rot, [
      [-48.2, -29.2],
      [40.0, -29.2],
      [50.8, 28.6],
      [-48.2, 28.6],
    ]);

    // 4 signature Raymond Hood materials -> 4 DCs total!
    const dnWhiteBrickMat = createWeatheredStoneMaterial({
      color: 0xf3f0e8,
      roughness: 0.70,
      metalness: 0.04,
      weathering: 0.42,
      blockW: 0.65,
      blockH: 0.26,
      seed: 68.1,
    });

    const dnGraniteMat = createWeatheredStoneMaterial({
      color: 0x3a3e46,
      roughness: 0.62,
      metalness: 0.08,
      weathering: 0.44,
      blockW: 1.5,
      blockH: 0.75,
      seed: 68.2,
    });

    // Bespoke unmistakable vertical white-glazed-brick piers over deep terracotta-red spandrels!
    const dnTex = makeFacadeTexture({
      bg: "#90392b",
      win: "#1a2836",
      winDeep: "#0c141d",
      mullion: "#f3f0e8",
      sill: "#b55240",
      spandrelTint: "#8c3527",
      cols: 12,
      rows: 16,
      winH: 0.54,
      horizontalRibbon: true,
      terracottaFins: { color: "#f4f1ea", finWidth: 0.42, shadowAlpha: 0.44 },
      seedOffset: 68,
    });
    const dnEm = makeFacadeTexture({
      lit: "#ffe3a4",
      cols: 12,
      rows: 16,
      winH: 0.54,
      horizontalRibbon: true,
      terracottaFins: { finWidth: 0.42 },
      isEmissive: true,
      seedOffset: 68,
    });
    const dnPbr = makeFacadePbrMap({
      cols: 12,
      rows: 16,
      winH: 0.54,
      horizontalRibbon: true,
      terracottaFins: { finWidth: 0.42 },
      matRough: 0.74,
      matMetal: 0.04,
      winRough: 0.09,
      winMetal: 0.58,
    });
    const dnFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: dnTex,
      emissive: 0xffe2a2,
      emissiveMap: dnEm,
      roughnessMap: dnPbr,
      metalnessMap: dnPbr,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.46,
      metricTile: [22, 56],
      roofMat: dnWhiteBrickMat,
      nightEmissives,
      baseIntensity: 1.12,
      seed: 68.3,
    });

    const dnBronzeMat = createPatinaMetalMaterial({
      color: 0xc29e5a,
      roughness: 0.26,
      metalness: 0.84,
      patina: 0.04,
      envMapIntensity: 1.40,
      seed: 68.4,
    });

    // 1. Dark-Granite Street Base Plinth & Exact DoITT-Shaped Foundation Apron
    addFoundationShapeApron(dn, dnLotPts, 0.20, 0, 0, apronBot, 0.05);
    addPolyExtrude(dn, dnLotPts, apronBot, 5.4 - apronBot, dnGraniteMat, true);

    // 2. Stepped Lower Printing-Plant & 1960 East Annex Wings (matching exact OSM geometry!)
    // Low 42nd St North-East podium (5.4m -> 14.5m)
    addBox(dn, 58.2, 9.1, 10.8, 5.4, dnFacadeMat, 10.8, -23.7);
    addParapetRim(dn, 58.4, 11.0, 14.4, 1.0, 0.65, dnWhiteBrickMat, 10.8, -23.7);

    // 9-Story South (41st St) & 2nd Ave Base Block (5.4m -> 35.0m)
    addBox(dn, 98.8, 29.6, 29.2, 5.4, dnFacadeMat, 1.2, 13.9);
    addBox(dn, 29.8, 29.6, 28.4, 5.4, dnFacadeMat, -33.3, -15.0); // West 42nd St entrance block -> 35m
    addParapetRim(dn, 99.0, 29.4, 34.8, 1.2, 0.75, dnWhiteBrickMat, 1.2, 13.9);

    // 14-Story Mid-South Annex Wing (35.0m -> 55.0m)
    addBox(dn, 68.8, 20.0, 24.4, 35.0, dnFacadeMat, 11.0, 11.5);
    addParapetRim(dn, 69.0, 24.6, 54.8, 1.2, 0.72, dnWhiteBrickMat, 11.0, 11.5);

    // 18-Story East-Central Slab Wing (5.4m -> 70.0m, x:[-18.4,+46.8], z:[-18.4,-0.8])
    addBox(dn, 65.2, 64.6, 17.6, 5.4, dnFacadeMat, 14.2, -9.6);
    addParapetRim(dn, 65.4, 17.8, 69.8, 1.35, 0.78, dnWhiteBrickMat, 14.2, -9.6);

    // 3. ICONIC 36-STORY VERTICAL STRIPED MAIN SLAB TOWER (35.0m -> 145.1m!)
    //    Located at exact OSM West position: x:[-43.6,-23.6] (tx = -33.6, W = 20.0m)
    const tx = -33.6;
    // South stepped mid shoulder (35m -> 100m)
    addBox(dn, 20.0, 65.0, 5.0, 35.0, dnFacadeMat, tx, 21.5);
    addParapetRim(dn, 20.2, 5.2, 99.8, 1.3, 0.65, dnWhiteBrickMat, tx, 21.5);

    // West & East flanking slab wings (35m -> 130.0m)
    addBox(dn, 4.6, 95.0, 21.0, 35.0, dnFacadeMat, -45.9, -12.2);
    addBox(dn, 5.2, 95.0, 21.2, 35.0, dnFacadeMat, -21.0, -12.1);
    addParapetRim(dn, 4.8, 21.2, 129.8, 1.4, 0.6, dnWhiteBrickMat, -45.9, -12.2);
    addParapetRim(dn, 5.4, 21.4, 129.8, 1.4, 0.6, dnWhiteBrickMat, -21.0, -12.1);

    // North 42nd St upper shoulder (35m -> 135.0m) & South upper shoulder (35m -> 140.0m)
    addBox(dn, 20.0, 100.0, 5.2, 35.0, dnFacadeMat, tx, -20.2);
    addParapetRim(dn, 20.2, 5.4, 134.8, 1.4, 0.65, dnWhiteBrickMat, tx, -20.2);
    addBox(dn, 20.0, 105.0, 5.6, 35.0, dnFacadeMat, tx, 16.2);
    addParapetRim(dn, 20.2, 5.8, 139.8, 1.4, 0.65, dnWhiteBrickMat, tx, 16.2);

    // Central 36-Story Flat-Topped Modernist Slab (35m -> 141.0m facade + 141.0..145.1m iconic white-brick fin screen!)
    addBox(dn, 20.0, 106.0, 31.2, 35.0, dnFacadeMat, tx, -2.2);
    // Recessed dark rooftop water-tank mechanical block screened behind the flat modernist parapet
    addBox(dn, 17.6, 3.6, 28.4, 141.0, dnGraniteMat, tx, -2.2);

    // Crisp 3D Sculpted Vertical White-Glazed Brick Pinstripe Piers running unbroken to EXACT 145.1m!
    for (let i = 0; i < 11; i++) {
      const fz = -17.4 + (i / 10) * 30.4;
      addBox(dn, 20.68, 110.1, 0.72, 35.0, dnWhiteBrickMat, tx, fz);
    }
    for (let i = 0; i < 7; i++) {
      const fx = tx - 9.6 + (i / 6) * 19.2;
      addBox(dn, 0.72, 110.1, 31.88, 35.0, dnWhiteBrickMat, fx, -2.2);
    }
    // Crisp flat modernist white-brick roof parapet cap reaching EXACT 145.1m!
    addParapetRim(dn, 20.6, 31.8, 143.8, 1.3, 0.85, dnWhiteBrickMat, tx, -2.2); // 143.8 + 1.3 = exact 145.1m!

    // 4. Iconic Carved Dark-Granite 42nd Street Grand Art Deco Entrance Portal (x = -33.6, z = -29.2, facing -Z!)
    const dn42Y = sampleLocalGroundY(dn.position, dn.position.y, rot, tx, -29.2, true);
    // Monumental 3-story carved Deer Isle granite frame rising proudly out of the white-brick base!
    addBox(dn, 17.4, 14.2, 1.8, dn42Y - 1.0, dnGraniteMat, tx, -28.8);
    // Stepped vertical fluted granite portal jambs & Art Deco gilded bronze sunrise relief frieze
    for (const sx of [-7.4, -5.8, 5.8, 7.4]) {
      addBox(dn, 0.95, 13.8, 0.85, dn42Y, dnGraniteMat, tx + sx, -29.75);
    }
    addBox(dn, 12.8, 1.85, 0.45, dn42Y + 9.2, dnBronzeMat, tx, -29.75);
    addTintedBox(dn, 11.4, 0.55, 0.16, dn42Y + 9.85, sharedWarmLobbyMat, tx, -29.96, null, false);

    placeGroundedPortal(dn, rot, tx, -29.2, Math.PI, 12.6, 8.8, {
      frameMat: dnBronzeMat,
      surroundMat: dnGraniteMat,
      accentMat: dnBronzeMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 1.9,
      canopyY: 3.95,
    });

    // Secondary East 42nd Street Annex Entrance Portal
    placeGroundedPortal(dn, rot, 14.0, -29.2, Math.PI, 9.2, 7.6, {
      frameMat: dnBronzeMat,
      surroundMat: dnGraniteMat,
      accentMat: dnBronzeMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.6,
      canopyY: 3.7,
    });
  }
}
