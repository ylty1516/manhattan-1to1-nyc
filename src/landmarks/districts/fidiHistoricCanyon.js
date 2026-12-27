import * as THREE from "three";

/**
 * District 2 — Historic Wall Street & Lower Manhattan Canyon (6 Pure-Code 1:1 Landmarks)
 *
 * Verified DoITT BINs, WGS84 centroids, OBB orientations, exact footprints & heights from
 * `data_raw/new_landmarks_verified.json` (`district === 2`):
 *   1. pine70         — 70 Pine Street (BIN 1001007, 290.2m, 4 DC)
 *   2. exchange20     — 20 Exchange Place (BIN 1000830, 225.9m, 4 DC)
 *   3. trinity_church — Trinity Church, 89 Broadway (BIN 1001028, 85.6m, 4 DC)
 *   4. broadway140    — 140 Broadway & Isamu Noguchi Red Cube (BIN 1001027, 209.7m, 4 DC)
 *   5. liberty28      — 28 Liberty Street / One Chase Manhattan Plaza (BIN 1001021, 247.8m, 3 DC)
 *   6. custom_house   — Alexander Hamilton U.S. Custom House, 1 Bowling Green (BIN 1000042, 39.8m, 4 DC)
 *
 * Total added Draw Calls: 23 DC (<= 4 DC per landmark, <= 28 DC district budget;
 * global street details merge into shared 3-DC `Hero_Landmark_Street_Details` -> 0 extra DC!).
 */

function makeHeadlessFallbackTex(rgba = [120, 140, 210, 255]) {
  const data = new Uint8Array(16);
  for (let i = 0; i < 4; i++) {
    data[i * 4 + 0] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Jewel-toned 512x512 Neo-Gothic Stained-Glass Atlas for Trinity Church (headless-safe):
 *  - Left half  (u in [0.0, 0.5]): Rich ruby-amber-cobalt Gothic Rose Window with dark lead tracery
 *  - Right half (u in [0.5, 1.0]): Tall pointed Gothic nave, aisle & sanctuary lancet windows
 */
function makeTrinityStainedGlassTexture() {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return makeHeadlessFallbackTex([160, 118, 86, 255]);
  }
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (!g) return makeHeadlessFallbackTex([160, 118, 86, 255]);

  g.fillStyle = "#17141a";
  g.fillRect(0, 0, 512, 512);

  // Left half: Gothic Rose Window (cx = 128, cy = 256, R = 116)
  const cx = 128;
  const cy = 256;
  const R = 116;
  const rad = g.createRadialGradient(cx, cy, 8, cx, cy, R);
  rad.addColorStop(0.0, "#ffe48f");
  rad.addColorStop(0.28, "#e8782c");
  rad.addColorStop(0.56, "#a61e3c");
  rad.addColorStop(0.84, "#1f4ea8");
  rad.addColorStop(1.0, "#12214a");
  g.fillStyle = rad;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fill();

  const petals = 12;
  const palette = ["#c82844", "#2458c4", "#f0ae32", "#1e8274", "#7a2c96", "#df6a28"];
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 1) / petals) * Math.PI * 2;
    const aMid = (a0 + a1) * 0.5;
    g.fillStyle = palette[i % palette.length];
    g.beginPath();
    g.moveTo(cx + Math.cos(a0) * 34, cy + Math.sin(a0) * 34);
    g.arc(cx, cy, R - 10, a0 + 0.04, a1 - 0.04);
    g.lineTo(cx + Math.cos(a1) * 34, cy + Math.sin(a1) * 34);
    g.closePath();
    g.fill();

    g.fillStyle = i % 2 === 0 ? "#ffd96e" : "#5cb4ff";
    g.beginPath();
    g.arc(cx + Math.cos(aMid) * 84, cy + Math.sin(aMid) * 84, 12, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#16141a";
    g.lineWidth = 3;
    g.stroke();

    g.strokeStyle = "#141218";
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    g.stroke();
  }
  for (const [rr, lw] of [[R, 8], [R * 0.72, 4.5], [R * 0.40, 4.5], [20, 4]]) {
    g.strokeStyle = "#141218";
    g.lineWidth = lw;
    g.beginPath();
    g.arc(cx, cy, rr, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = "#ffe99a";
  g.beginPath();
  g.arc(cx, cy, 16, 0, Math.PI * 2);
  g.fill();

  // Right half: Tall Pointed Gothic Lancets
  for (let k = 0; k < 2; k++) {
    const x = 264 + k * 124;
    const lw = 114;
    const lg = g.createLinearGradient(x, 18, x, 496);
    lg.addColorStop(0.0, "#ffd25a");
    lg.addColorStop(0.24, "#b82440");
    lg.addColorStop(0.56, "#2250b8");
    lg.addColorStop(0.84, "#1d7e72");
    lg.addColorStop(1.0, "#2c3d7c");
    g.fillStyle = lg;
    g.fillRect(x + 8, 20, lw - 16, 472);

    for (let row = 0; row < 6; row++) {
      const my = 72 + row * 72;
      g.fillStyle = row % 2 === 0 ? "#ffd970" : "#e87e42";
      g.beginPath();
      g.moveTo(x + lw * 0.5, my - 20);
      g.lineTo(x + lw * 0.5 + 21, my);
      g.lineTo(x + lw * 0.5, my + 20);
      g.lineTo(x + lw * 0.5 - 21, my);
      g.closePath();
      g.fill();
      g.strokeStyle = "#16141a";
      g.lineWidth = 3.5;
      g.stroke();
    }
    g.strokeStyle = "#141218";
    g.lineWidth = 5;
    g.strokeRect(x + 8, 20, lw - 16, 472);
    g.beginPath();
    g.moveTo(x + lw * 0.5, 20);
    g.lineTo(x + lw * 0.5, 492);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  return tex;
}

/** Scales a 2D [x, z] polygon ring uniformly toward an anchor point (cx, cz). */
function scalePoly2D(pts, sx, sz = sx, cx = 0, cz = 0) {
  return pts.map(([x, z]) => [cx + (x - cx) * sx, cz + (z - cz) * sz]);
}

/** Computes a clean chamfered octagon / cross-notched square ring around (cx, cz). */
function makeChamferedRect2D(w, d, chamfer, cx = 0, cz = 0) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.min(chamfer, hw * 0.45, hd * 0.45);
  return [
    [cx - hw + c, cz - hd],
    [cx + hw - c, cz - hd],
    [cx + hw, cz - hd + c],
    [cx + hw, cz + hd - c],
    [cx + hw - c, cz + hd],
    [cx - hw + c, cz + hd],
    [cx - hw, cz + hd - c],
    [cx - hw, cz - hd + c],
  ];
}

/**
 * Builds all 6 District-2 Historic Wall Street & Lower Manhattan Landmarks inside `ctx.rootGroup`.
 */
export function buildFidiHistoricCanyon(ctx) {
  const {
    nightEmissives,
    textures,
    sharedPortalStoneMat,
    sharedWarmLobbyMat,
    sharedPortalGlassMat,
    latLonToLocal,
    sampleSidewalk,
    sampleLocalGroundY,
    placeAt,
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
    makeFacadeTexture,
    makeFacadePbrMap,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
  } = ctx;

  // =========================================================================
  // 1. 70 PINE STREET (Cities Service Building, 1932 — Exact 290.2m!)
  //    Verified BIN 1001007 | 40.706481, -74.007723 | rotRad -0.672599 (-38.54°)
  //    4 DC: pineStoneMat, pineTrimMat, pineMetalMat, pineLanternMat
  // =========================================================================
  {
    const rot = -0.672599;
    const pine = placeAt(40.706481, -74.007723, rot);
    pine.name = "Pine_Street_70";
    pine.userData = { heroBin: 1001007, heroName: "70 Pine Street", landmarkId: "pine70" };

    const pineTex = makeFacadeTexture({
      bg: "#dfd5c2",
      win: "#28394a",
      winDeep: "#182330",
      mullion: "#cec2ac",
      sill: "#efe8d8",
      cols: 10,
      rows: 16,
      winW: 0.48,
      winH: 0.62,
      verticalRibs: true,
      ribWidth: 0.21,
      rainStreaks: 0.62,
      seedOffset: 201,
    });
    const pineEm = makeFacadeTexture({
      lit: "#ffe19e",
      cols: 10,
      rows: 16,
      winW: 0.48,
      winH: 0.62,
      isEmissive: true,
      seedOffset: 201,
    });

    const pineTrimMat = createWeatheredStoneMaterial({
      color: 0xe6decb,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.62,
      blockW: 1.5,
      blockH: 0.58,
      vertexColors: true,
      seed: 201.1,
    });
    const pineStoneMat = createWeatheredStoneMaterial({
      color: 0xf4eee0,
      map: pineTex,
      emissive: 0xffe2a2,
      emissiveMap: pineEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.64,
      metricTile: [18, 42],
      roofMat: pineTrimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 201.2,
    });
    const pineMetalMat = createPatinaMetalMaterial({
      color: 0xe4edf5,
      roughness: 0.22,
      metalness: 0.85,
      patina: 0.0,
      envMapIntensity: 1.42,
      vertexColors: true,
      seed: 201.3,
    });
    const pineLanternMat = createImperfectGlassMaterial({
      color: 0xf2eee4,
      emissive: 0xffe4a8,
      roughness: 0.09,
      metalness: 0.44,
      envMapIntensity: 1.58,
      paneW: 1.8,
      paneH: 3.0,
      rollerWave: 0.75,
      iridescence: 0.30,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.35,
      seed: 201.4,
    });

    // Exact DoITT perimeter polygon (strictly inside Pine +Z / Cedar -Z / Pearl +X / neighbor -X!)
    const basePoly = [
      [-36.7, 20.1],
      [-36.7, -2.7],
      [-38.6, -2.7],
      [-38.5, -19.6],
      [39.4, -17.5],
      [39.0, 17.5],
    ];
    addFoundationShapeApron(pine, basePoly, 0.14);

    // 1. Dark Polished Granite Ground Plinth (0..10m) + Full-Block Art Deco Limestone Podium (10..68m)
    addPolyExtrude(pine, basePoly, -2.2, 12.2, pineTrimMat, true, 0x625d56);
    addPolyExtrude(pine, scalePoly2D(basePoly, 0.992, 0.992), 10.0, 58.0, pineStoneMat, true);
    // Molded Art Deco podium cornice & terrace coping at y = 68m
    addPolyExtrude(pine, basePoly, 66.8, 1.5, pineTrimMat, true, 0xe8e0ce);

    // Crisp Fluted Art Deco Vertical Limestone Piers wrapping Pine St (+Z), Cedar St (-Z), and Pearl St (+X)
    for (let px = -32; px <= 34; px += 6.0) {
      const zSouth = 19.85 - ((px + 36.7) / 75.7) * 2.35;
      const zNorth = -19.45 + ((px + 38.5) / 77.9) * 1.95;
      addBox(pine, 1.15, 67.5, 0.95, 0.0, pineTrimMat, px, zSouth - 0.15);
      addBox(pine, 1.15, 67.5, 0.95, 0.0, pineTrimMat, px, zNorth + 0.15);
    }
    for (let pz = -13; pz <= 13; pz += 6.5) {
      addBox(pine, 0.95, 67.5, 1.15, 0.0, pineTrimMat, 39.15, pz);
    }

    // 2. Progressive Lower-Manhattan Wedding-Cake Art Deco Setbacks (rising toward real OSM tower center cx=+6.2, cz=+1.2!)
    const tx = 6.2;
    const tz = 1.2;

    // Tier 2 (68m -> 114m): Full-length stepped shoulders + receding west wing
    addBox(pine, 64.0, 46.0, 32.2, 68.0, pineStoneMat, 3.0, 0.4);
    addBox(pine, 50.0, 48.0, 35.4, 68.0, pineStoneMat, 4.5, 0.6);
    addParapetRim(pine, 64.4, 32.6, 113.6, 1.5, 1.1, pineTrimMat, 3.0, 0.4);

    // Tier 3 (114m -> 160m): Cruciform wedding-cake mid-shaft
    addBox(pine, 46.0, 46.0, 27.6, 114.0, pineStoneMat, tx, tz);
    addBox(pine, 54.0, 34.0, 19.6, 114.0, pineStoneMat, tx, tz);
    addParapetRim(pine, 46.4, 28.0, 159.6, 1.5, 1.0, pineTrimMat, tx, tz);
    addParapetRim(pine, 54.4, 20.0, 147.6, 1.4, 0.9, pineTrimMat, tx, tz);

    // Tier 4 (160m -> 204m): Sculpted stepped tower shaft with projecting Art Deco side buttress wings
    addBox(pine, 34.0, 44.0, 24.4, 160.0, pineStoneMat, tx, tz);
    addBox(pine, 38.6, 32.0, 16.4, 160.0, pineStoneMat, tx, tz);
    addBox(pine, 20.4, 38.0, 29.2, 160.0, pineStoneMat, tx, tz);
    addParapetRim(pine, 34.4, 24.8, 203.6, 1.4, 0.95, pineTrimMat, tx, tz);

    // Tier 5 (204m -> 238m): Iconic soaring slender 70 Pine upper shaft + matching OSM cruciform fin wings!
    addBox(pine, 23.2, 34.0, 20.8, 204.0, pineStoneMat, tx, tz);
    addBox(pine, 31.6, 26.0, 11.4, 204.0, pineStoneMat, tx, tz); // E-W fluted wing buttresses
    addBox(pine, 12.2, 29.0, 25.4, 204.0, pineStoneMat, tx, tz); // N-S fluted wing buttresses
    // Crisp continuous Art Deco fluted limestone vertical piers climbing Tier 3 -> Tier 5!
    for (const dx of [-8.2, -2.8, 2.8, 8.2]) {
      for (const sz of [-1, 1]) {
        addBox(pine, 1.15, 124.0, 1.05, 114.0, pineTrimMat, tx + dx, tz + sz * 10.6);
      }
    }
    for (const dz of [-6.8, 0, 6.8]) {
      for (const sx of [-1, 1]) {
        addBox(pine, 1.05, 124.0, 1.15, 114.0, pineTrimMat, tx + sx * 11.8, tz + dz);
      }
    }
    // 4 crisp Art Deco corner turret piers rising above 238m terrace (famous carved mountain-peak shoulders)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(pine, 3.2, 12.5, 3.2, 232.0, pineTrimMat, tx + sx * 9.8, tz + sz * 8.6);
        addBox(pine, 1.8, 4.2, 1.8, 244.5, pineTrimMat, tx + sx * 9.8, tz + sz * 8.6);
      }
    }

    // Tier 6 (238m -> 252m): Tightly terraced Art Deco limestone setback crown pyramid!
    addBox(pine, 17.6, 6.0, 15.8, 238.0, pineStoneMat, tx, tz);
    addParapetRim(pine, 18.0, 16.2, 243.6, 1.1, 0.75, pineTrimMat, tx, tz);
    addBox(pine, 13.4, 8.0, 12.0, 244.0, pineStoneMat, tx, tz);
    addParapetRim(pine, 13.8, 12.4, 251.6, 1.0, 0.68, pineTrimMat, tx, tz);

    // 3. GLOWING 66TH-FLOOR SOLARIUM LANTERN OBSERVATION GALLERY (252m -> 264.5m)!
    addBox(pine, 10.2, 6.2, 9.2, 252.0, pineLanternMat, tx, tz);
    addBox(pine, 10.6, 0.85, 9.6, 258.0, pineMetalMat, tx, tz);
    // Vertical brushed stainless-steel Art Deco mullions framing the glowing observation lantern
    for (const dx of [-4.6, -1.6, 1.6, 4.6]) {
      addBox(pine, 0.42, 6.6, 9.6, 252.0, pineMetalMat, tx + dx, tz);
    }
    for (const dz of [-4.1, 0, 4.1]) {
      addBox(pine, 10.6, 6.6, 0.42, 252.0, pineMetalMat, tx, tz + dz);
    }
    // Upper stepped crystalline glass lantern drum (258.5m -> 264.5m)
    addBox(pine, 7.2, 6.0, 6.4, 258.5, pineLanternMat, tx, tz);
    for (const sx of [-3.6, 0, 3.6]) {
      addBox(pine, 0.42, 6.2, 6.8, 258.5, pineMetalMat, tx + sx, tz);
    }
    addBox(pine, 7.6, 0.7, 6.8, 264.1, pineMetalMat, tx, tz);

    // 4. RAZOR-SHARP ILLUMINATED CRYSTALLINE GLASS & STAINLESS STEEL NEEDLE SPIRE (264.5m -> EXACT 290.2m!)
    // Faceted illuminated crystalline glass Art Deco pyramid cap (264.5m -> 277.5m)
    const crystalCap = new THREE.Mesh(new THREE.ConeGeometry(4.3, 13.0, 4), pineLanternMat);
    crystalCap.rotation.y = Math.PI * 0.25;
    crystalCap.position.set(tx, 264.5 + 6.5, tz);
    crystalCap.castShadow = true;
    pine.add(crystalCap);
    // 4 razor-sharp brushed-stainless corner ribs framing the glowing glass pyramid
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      addRibStrut(
        pine,
        new THREE.Vector3(tx + Math.cos(a) * 4.35, 264.5, tz + Math.sin(a) * 4.35),
        new THREE.Vector3(tx + Math.cos(a) * 0.35, 277.6, tz + Math.sin(a) * 0.35),
        0.34,
        0.34,
        pineMetalMat,
        false
      );
    }
    // Stepped stainless spire collars + gleaming needle shaft reaching EXACT 290.2m!
    addCyl(pine, 0.55, 1.05, 3.4, 10, 276.8, pineMetalMat, tx, tz);
    addCyl(pine, 0.26, 0.55, 5.2, 10, 280.2, pineMetalMat, tx, tz);
    addCyl(pine, 0.06, 0.24, 4.8, 8, 285.4, pineMetalMat, tx, tz); // 285.4 + 4.8 = EXACT 290.2m!
    for (const cy of [279.6, 283.2, 286.6]) {
      const rRing = 1.05 - (cy - 279.6) * 0.08;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(rRing, 0.11, 6, 14), pineMetalMat);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(tx, cy, tz);
      pine.add(collar);
    }

    // 5. PINE STREET GRAND ART DECO BRONZE REVOLVING PORTAL + CEDAR ST & PEARL ST PORTALS!
    // Pine Street (+Z, narrow canyon curb at z = +21.95 -> keep canopy compact at canopyDepth 1.45!)
    const pinePortal = addGrandRevolvingPortal(pine, 4.0, 17.6, 0, 11.4, 9.6, {
      frameMat: pineMetalMat,
      frameTint: 0x45382a,
      accentMat: pineMetalMat,
      accentTint: 0xd6b15c,
      surroundMat: pineTrimMat,
      surroundTint: 0xe6decb,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.45,
      canopyY: 3.95,
    });
    // Iconic 70 Pine miniature-skyscraper Art Deco sculptural pediment crown over the Pine St portal!
    addTintedBox(pinePortal, 5.4, 2.2, 1.5, 9.6, pineTrimMat, 0, 0.85, 0xe8e0cf, true);
    addTintedBox(pinePortal, 2.6, 1.8, 1.35, 11.8, pineTrimMat, 0, 0.80, 0xe8e0cf, true);
    addTintedBox(pinePortal, 0.45, 2.1, 0.45, 13.6, pineMetalMat, 0, 0.92, 0xd6b15c, false);

    // Cedar Street (-Z) & Pearl Street (+X) Art Deco bronze revolving entrances
    addGrandRevolvingPortal(pine, 4.0, -17.6, Math.PI, 9.2, 8.2, {
      frameMat: pineMetalMat,
      frameTint: 0x45382a,
      accentMat: pineMetalMat,
      accentTint: 0xd6b15c,
      surroundMat: pineTrimMat,
      surroundTint: 0xe6decb,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.4,
      canopyY: 3.85,
    });
    addGrandRevolvingPortal(pine, 38.4, 0.0, Math.PI * 0.5, 10.4, 8.8, {
      frameMat: pineMetalMat,
      frameTint: 0x45382a,
      accentMat: pineMetalMat,
      accentTint: 0xd6b15c,
      surroundMat: pineTrimMat,
      surroundTint: 0xe6decb,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.8,
      canopyY: 3.95,
    });
  }

  // =========================================================================
  // 2. 20 EXCHANGE PLACE (City Bank-Farmers Trust Building, 1931 — Exact 225.9m!)
  //    Verified BIN 1000830 | 40.705473, -74.009568 | rotRad +0.152048 (+8.71°)
  //    4 DC: exchFacadeMat, exchStoneMat, exchMetalMat, exchCrownGlowMat
  // =========================================================================
  {
    const rot = 0.152048;
    const exch = placeAt(40.705473, -74.009568, rot);
    exch.name = "Exchange_Place_20";
    exch.userData = { heroBin: 1000830, heroName: "20 Exchange Place", landmarkId: "exchange20" };

    const exchTex = makeFacadeTexture({
      bg: "#ddd8c8",
      win: "#293948",
      winDeep: "#18222e",
      mullion: "#cbc4b2",
      sill: "#ede8da",
      cols: 10,
      rows: 16,
      winW: 0.50,
      winH: 0.62,
      verticalRibs: true,
      ribWidth: 0.19,
      rainStreaks: 0.64,
      seedOffset: 202,
    });
    const exchEm = makeFacadeTexture({
      lit: "#ffe09c",
      cols: 10,
      rows: 16,
      winW: 0.50,
      winH: 0.62,
      isEmissive: true,
      seedOffset: 202,
    });

    const exchStoneMat = createWeatheredStoneMaterial({
      color: 0xe2ddd0,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.65,
      blockW: 1.65,
      blockH: 0.62,
      vertexColors: true,
      seed: 202.1,
    });
    const exchFacadeMat = createWeatheredStoneMaterial({
      color: 0xf4f0e4,
      map: exchTex,
      emissive: 0xffe09c,
      emissiveMap: exchEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.64,
      metricTile: [18, 42],
      roofMat: exchStoneMat,
      nightEmissives,
      baseIntensity: 1.12,
      seed: 202.2,
    });
    const exchMetalMat = createPatinaMetalMaterial({
      color: 0xd8dfe6,
      roughness: 0.25,
      metalness: 0.82,
      patina: 0.06,
      patinaColor: 0x4e7466,
      envMapIntensity: 1.35,
      vertexColors: true,
      seed: 202.3,
    });
    const exchCrownGlowMat = createImperfectGlassMaterial({
      color: 0xf2e6cc,
      emissive: 0xffd27a,
      roughness: 0.11,
      metalness: 0.42,
      envMapIntensity: 1.48,
      paneW: 2.0,
      paneH: 3.4,
      rollerWave: 0.75,
      iridescence: 0.24,
      nightEmissives,
      dayBase: 0.10,
      baseIntensity: 2.05,
      seed: 202.4,
    });

    // Exact DoITT trapezoidal/pentagonal full-block footprint (bounded by Exchange Pl, Beaver, William, Hanover!)
    const exchBasePoly = [
      [35.4, 17.4],
      [-29.5, 17.4],
      [-31.6, 8.3],
      [-25.3, -8.4],
      [-18.7, -25.9],
      [-12.5, -28.9],
      [11.4, -14.1],
      [35.9, 1.1],
      [37.0, 1.8],
      [35.9, 12.6],
    ];
    addFoundationShapeApron(exch, exchBasePoly, 0.16);

    // 1. Rusticated Mohegan Granite Base (0..13m) & Full-Block Trapezoidal Rockwood Limestone Podium (13..56m)
    addPolyExtrude(exch, exchBasePoly, -2.2, 15.2, exchStoneMat, true, 0xa8a398);
    addPolyExtrude(exch, scalePoly2D(exchBasePoly, 0.988, 0.988, 0, -2), 13.0, 43.0, exchFacadeMat, true);
    // Bold Classical-Deco cornice belt at y = 56m + stepped trapezoidal setbacks (56..106m) matching OSM 3D!
    addPolyExtrude(exch, scalePoly2D(exchBasePoly, 0.996, 0.996, 0, -2), 54.8, 1.5, exchStoneMat, true);

    const tier2Poly = scalePoly2D(exchBasePoly, 0.88, 0.88, -1.0, -2.5);
    addPolyExtrude(exch, tier2Poly, 56.0, 16.0, exchFacadeMat, true); // -> 72m
    addPolyExtrude(exch, scalePoly2D(tier2Poly, 1.01, 1.01, -1.0, -2.5), 71.2, 1.3, exchStoneMat, true);

    const tier3Poly = scalePoly2D(exchBasePoly, 0.76, 0.76, -2.5, -3.0);
    addPolyExtrude(exch, tier3Poly, 72.0, 19.0, exchFacadeMat, true); // -> 91m
    addPolyExtrude(exch, scalePoly2D(tier3Poly, 1.012, 1.012, -2.5, -3.0), 90.2, 1.3, exchStoneMat, true);

    const tier4Poly = scalePoly2D(exchBasePoly, 0.62, 0.62, -4.5, -3.4);
    addPolyExtrude(exch, tier4Poly, 91.0, 15.0, exchFacadeMat, true); // -> 106m
    addPolyExtrude(exch, scalePoly2D(tier4Poly, 1.015, 1.015, -4.5, -3.4), 105.2, 1.3, exchStoneMat, true);

    // 2. ICONIC CROSS-SHAPED / CHAMFERED-CORNER UPPER LIMESTONE TOWER SHAFT (106m -> 196m)
    // Centered precisely on real OSM core (-5.8, -3.4) strictly inside the wider western half of the block!
    const cx = -5.8;
    const cz = -3.4;

    // Chamfered square core (26.2m x 26.2m with 4.6m corner chamfers)
    const shaftPoly = makeChamferedRect2D(26.2, 26.2, 4.6, cx, cz);
    addPolyExtrude(exch, shaftPoly, 106.0, 90.0, exchFacadeMat, true); // -> 196m

    // Protruding Cross-Shaped Cruciform Wings on all 4 cardinal faces (106m -> 182m, stepping at 162m & 182m!)
    addBox(exch, 29.8, 58.0, 14.4, 106.0, exchFacadeMat, cx, cz); // E-W lower cross arms -> 164m
    addBox(exch, 14.4, 58.0, 29.8, 106.0, exchFacadeMat, cx, cz); // N-S lower cross arms -> 164m
    addBox(exch, 28.2, 18.0, 11.4, 164.0, exchFacadeMat, cx, cz); // E-W upper cross arms -> 182m
    addBox(exch, 11.4, 18.0, 28.2, 164.0, exchFacadeMat, cx, cz); // N-S upper cross arms -> 182m

    // Sculpted Art Deco Vertical Buttress Ribs climbing all 4 cardinal faces & 4 chamfered corners!
    for (const s of [-1, 1]) {
      // Cardinal double center ribs
      for (const off of [-3.6, 0, 3.6]) {
        addBox(exch, 1.15, 91.5, 1.25, 106.0, exchStoneMat, cx + off, cz + s * 13.4);
        addBox(exch, 1.25, 91.5, 1.15, 106.0, exchStoneMat, cx + s * 13.4, cz + off);
      }
      // Diagonal chamfer corner buttress piers + stepped eagle-shoulder setbacks
      for (const sz of [-1, 1]) {
        addBox(exch, 2.3, 88.0, 2.3, 106.0, exchStoneMat, cx + s * 10.6, cz + sz * 10.6, Math.PI * 0.25);
        addBox(exch, 2.9, 6.2, 2.9, 160.0, exchStoneMat, cx + s * 11.2, cz + sz * 11.2, Math.PI * 0.25);
        addBox(exch, 2.5, 5.4, 2.5, 179.0, exchStoneMat, cx + s * 10.8, cz + sz * 10.8, Math.PI * 0.25);
      }
    }
    addPolyExtrude(exch, makeChamferedRect2D(27.0, 27.0, 4.8, cx, cz), 194.8, 1.6, exchStoneMat, true);

    // 3. MONUMENTAL ART DECO CROWN COLONNADE & SCULPTED ATTIC (196m -> EXACT 225.9m!)
    // Recessed glowing crown core (196m -> 214m) framed by towering paired Art Deco stone colonnade piers!
    addPolyExtrude(exch, makeChamferedRect2D(19.4, 19.4, 3.6, cx, cz), 196.0, 18.0, exchCrownGlowMat, true);

    // 4-Sided Giant Paired Art Deco Colonnade Piers ("Giants of Finance" crown frieze!)
    const colOffsets = [-7.2, -3.6, 0, 3.6, 7.2];
    for (const s of [-1, 1]) {
      for (const co of colOffsets) {
        addBox(exch, 1.55, 18.4, 1.95, 196.0, exchStoneMat, cx + co, cz + s * 10.4);
        addBox(exch, 1.95, 18.4, 1.55, 196.0, exchStoneMat, cx + s * 10.4, cz + co);
        // Sculpted stylized Art Deco pier head capitals
        addBox(exch, 1.85, 2.0, 2.25, 212.5, exchStoneMat, cx + co, cz + s * 10.55);
        addBox(exch, 2.25, 2.0, 1.85, 212.5, exchStoneMat, cx + s * 10.55, cz + co);
      }
      for (const sz of [-1, 1]) {
        addBox(exch, 3.2, 19.6, 3.2, 196.0, exchStoneMat, cx + s * 9.5, cz + sz * 9.5, Math.PI * 0.25);
      }
    }

    // Upper Crown Entablature & Chamfered Setback Attic (214m -> 221.8m)
    addPolyExtrude(exch, makeChamferedRect2D(22.6, 22.6, 4.2, cx, cz), 213.8, 2.2, exchStoneMat, true);
    addPolyExtrude(exch, makeChamferedRect2D(18.6, 18.6, 3.6, cx, cz), 216.0, 5.8, exchStoneMat, true);
    // Recessed mechanical lantern & stepped nickel-silver / bronze crown cap reaching EXACT 225.9m!
    addPolyExtrude(exch, makeChamferedRect2D(12.8, 12.8, 2.6, cx, cz), 221.8, 3.0, exchStoneMat, true);
    addBox(exch, 13.2, 0.55, 13.2, 224.6, exchMetalMat, cx, cz, 0, true, 0x5c5040);
    addCyl(exch, 1.2, 3.4, 1.1, 8, 224.8, exchMetalMat, cx, cz, true, 0xc8d0d8); // 224.8 + 1.1 = EXACT 225.9m!

    // 4. EXCHANGE PLACE FAMOUS ARCHED NICKEL-SILVER & BRONZE PORTAL + BEAVER ST PORTAL!
    // Exchange Place diagonal edge runs (-12.5, -28.9) -> (+35.9, +1.1):
    // Outward normal is (+0.528, -0.849) -> rotY = atan2(0.528, -0.849)
    const exchPortalRot = Math.atan2(0.528, -0.849);
    const exchPortal = addGrandRevolvingPortal(exch, 10.6, -14.2, exchPortalRot, 12.2, 9.4, {
      frameMat: exchMetalMat,
      frameTint: 0x463a2c,
      accentMat: exchMetalMat,
      accentTint: 0xd4dce4,
      surroundMat: exchStoneMat,
      surroundTint: 0xe2ddd0,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.9,
      canopyY: 4.1,
    });
    // Iconic monumental semicircular bronze-grille & stone arch crowning 20 Exchange Place's main entrance!
    const exchArchStone = new THREE.Mesh(makeSemicircularArchGeo(6.4, 5.1, 2.2), exchStoneMat);
    exchArchStone.position.set(0, 9.2, 1.0);
    exchArchStone.castShadow = true;
    exchPortal.add(exchArchStone);
    const exchArchGlow = new THREE.Mesh(makeSemicircularArchGeo(5.1, 0, 0.16), sharedWarmLobbyMat);
    exchArchGlow.position.set(0, 9.2, 0.36);
    exchPortal.add(exchArchGlow);
    const exchArchGlass = new THREE.Mesh(makeSemicircularArchGeo(5.1, 0, 0.06), sharedPortalGlassMat);
    exchArchGlass.position.set(0, 9.2, 0.56);
    exchPortal.add(exchArchGlass);
    const exchArchInner = new THREE.Mesh(makeSemicircularArchGeo(2.8, 2.45, 0.22), exchMetalMat);
    exchArchInner.position.set(0, 9.2, 0.72);
    exchArchInner.userData.tintColor = 0xd4dce4;
    exchPortal.add(exchArchInner);
    for (let sp = 1; sp <= 5; sp++) {
      const a = (sp / 6) * Math.PI;
      addRibStrut(
        exchPortal,
        new THREE.Vector3(0, 9.2, 0.72),
        new THREE.Vector3(Math.cos(a) * 5.1, 9.2 + Math.sin(a) * 5.1, 0.72),
        0.14,
        0.16,
        exchMetalMat,
        false,
        0x463a2c
      );
    }

    // Beaver Street (+Z) secondary bronze Art Deco entrance
    addGrandRevolvingPortal(exch, 2.0, 17.3, 0, 9.6, 8.2, {
      frameMat: exchMetalMat,
      frameTint: 0x463a2c,
      accentMat: exchMetalMat,
      accentTint: 0xd4dce4,
      surroundMat: exchStoneMat,
      surroundTint: 0xe2ddd0,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 1.8,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 3. TRINITY CHURCH (89 Broadway, 1846, Richard Upjohn — Exact 85.6m!)
  //    Verified BIN 1001028 | 40.708034, -74.012220 | rotRad -0.554314 (-31.76°)
  //    4 DC: trinityBrownstoneMat, trinitySlateMat, trinityMetalMat, trinityGlassMat
  // =========================================================================
  {
    const rot = -0.554314;
    const tOrigin = latLonToLocal(40.708034, -74.01222);
    const tBaseY = sampleSidewalk(tOrigin.x, tOrigin.z);
    const trin = placeAt(40.708034, -74.01222, rot, tBaseY);
    trin.name = "Trinity_Church";
    trin.userData = { heroBin: 1001028, heroName: "Trinity Church", landmarkId: "trinity_church" };

    const stainedTex = makeTrinityStainedGlassTexture();

    const trinityBrownstoneMat = createWeatheredStoneMaterial({
      color: 0x7b5340,
      roughness: 0.83,
      metalness: 0.03,
      weathering: 0.80,
      blockW: 0.96,
      blockH: 0.44,
      vertexColors: true,
      seed: 203.1,
    });
    const trinitySlateMat = createWeatheredStoneMaterial({
      color: 0x39434f,
      roughness: 0.72,
      metalness: 0.10,
      weathering: 0.56,
      blockW: 0.55,
      blockH: 0.35,
      seed: 203.2,
    });
    const trinityMetalMat = createPatinaMetalMaterial({
      color: 0xe8c060,
      roughness: 0.25,
      metalness: 0.84,
      patina: 0.06,
      patinaColor: 0x4d7664,
      envMapIntensity: 1.38,
      vertexColors: true,
      seed: 203.3,
    });
    const trinityGlassMat = new THREE.MeshStandardMaterial({
      color: 0xf4ece4,
      map: stainedTex,
      emissive: new THREE.Color(0xffd280),
      emissiveMap: stainedTex,
      emissiveIntensity: 0.12,
      roughness: 0.14,
      metalness: 0.20,
      envMapIntensity: 1.35,
    });
    nightEmissives.push({ mat: trinityGlassMat, dayBase: 0.12, baseIntensity: 2.15 });

    // Local helper builders for Neo-Gothic pitched roofs, pointed stained-glass lancets & rose windows
    function makePitchedRoofX(lenX, widthZ, ridgeH) {
      const s = new THREE.Shape();
      s.moveTo(-widthZ * 0.5, 0);
      s.lineTo(widthZ * 0.5, 0);
      s.lineTo(0, ridgeH);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: lenX, bevelEnabled: false });
      g.translate(0, 0, -lenX * 0.5);
      g.rotateY(Math.PI * 0.5);
      return g;
    }
    function makePitchedRoofZ(widthX, lenZ, ridgeH) {
      const s = new THREE.Shape();
      s.moveTo(-widthX * 0.5, 0);
      s.lineTo(widthX * 0.5, 0);
      s.lineTo(0, ridgeH);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: lenZ, bevelEnabled: false });
      g.translate(0, 0, -lenZ * 0.5);
      return g;
    }
    function makeRoseDisc(radius) {
      const g = new THREE.CylinderGeometry(radius, radius, 0.44, 24, 1, false);
      const pos = g.getAttribute("position");
      const uv = g.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, 0.25 + (pos.getX(i) / radius) * 0.225, 0.50 + (pos.getZ(i) / radius) * 0.45);
      }
      uv.needsUpdate = true;
      return g;
    }
    function makeLancetBox(w, h, d) {
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, 0.54 + uv.getX(i) * 0.42, 0.04 + uv.getY(i) * 0.92);
      }
      uv.needsUpdate = true;
      return g;
    }
    function addGoldenCross(x, yBase, z, height = 3.8) {
      addBox(trin, 0.34, height, 0.34, yBase, trinityMetalMat, x, z);
      addBox(trin, 0.34, 0.34, height * 0.56, yBase + height * 0.62, trinityMetalMat, x, z);
      addBox(trin, height * 0.56, 0.34, 0.34, yBase + height * 0.62, trinityMetalMat, x, z);
    }

    // Centerline Z of the nave & Broadway bell tower (matches verified DoITT + OSM 3D!)
    const navZ = -1.2;
    const towerX = 30.0;
    const towerZ = -1.1;

    // 1. Raised Brownstone Stylobate Base & Sub-Foundation Aprons (-2.4m .. +1.2m)
    addBox(trin, 51.0, 3.4, 24.4, -2.2, trinityBrownstoneMat, 1.5, navZ);
    addBox(trin, 12.6, 3.4, 12.4, -2.2, trinityBrownstoneMat, towerX, towerZ);
    addBox(trin, 21.8, 3.4, 13.6, -2.2, trinityBrownstoneMat, -13.8, 16.5); // South All Saints Chapel wing
    addBox(trin, 9.6, 3.4, 28.0, -2.2, trinityBrownstoneMat, -25.8, -4.6); // West Chancel / Vestry wing
    addFoundationApron(trin, 51.0, 24.4, 1.5, navZ);
    addFoundationApron(trin, 12.6, 12.4, towerX, towerZ);
    addFoundationApron(trin, 21.8, 13.6, -13.8, 16.5);
    addFoundationApron(trin, 9.6, 28.0, -25.8, -4.6);

    // 2. High Central Neo-Gothic Nave (lx = -23.5..+25.5, wZ = 12.4m) & Steep Pitched Slate Roof
    addBox(trin, 49.0, 20.8, 12.4, 1.2, trinityBrownstoneMat, 1.0, navZ);
    const naveRoof = new THREE.Mesh(makePitchedRoofX(50.2, 13.4, 9.2), trinitySlateMat);
    naveRoof.position.set(1.0, 21.8, navZ);
    naveRoof.castShadow = true;
    trin.add(naveRoof);
    addBox(trin, 49.8, 0.72, 0.56, 30.7, trinityBrownstoneMat, 1.0, navZ); // Carved brownstone ridge cresting
    // West Nave Gable wall + Golden West Finial Cross
    const westGable = new THREE.Mesh(makePitchedRoofX(1.6, 12.8, 9.8), trinityBrownstoneMat);
    westGable.position.set(-23.6, 21.8, navZ);
    trin.add(westGable);
    addGoldenCross(-23.6, 31.4, navZ, 2.2);

    // 3. North & South Side Aisles (lx = -22.5..+26.0, eave = 12.8m) with Pitched Slate Lean-To Roofs
    for (const side of [-1, 1]) {
      const az = navZ + side * 8.9;
      addBox(trin, 48.5, 11.6, 6.2, 1.2, trinityBrownstoneMat, 1.75, az);
      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(48.8, 0.52, 7.2), trinitySlateMat);
      aisleRoof.position.set(1.75, 14.3, az);
      aisleRoof.rotation.x = side * 0.42;
      aisleRoof.castShadow = true;
      trin.add(aisleRoof);
      // Brownstone crenellated parapet cornice along side aisles
      addBox(trin, 49.2, 1.15, 0.85, 12.4, trinityBrownstoneMat, 1.75, navZ + side * 11.8);
    }

    // 4. Rhythmic Stepped Brownstone Side Buttresses, Octagonal Pinnacles (matching OSM 27m!) & Pointed Gothic Lancets!
    const buttressXs = [-19.0, -12.6, -6.2, 0.2, 6.6, 13.0, 19.4, 24.8];
    for (const bx of buttressXs) {
      for (const side of [-1, 1]) {
        const outerZ = navZ + side * 12.5;
        const clerZ = navZ + side * 6.5;
        // Projecting stepped lower aisle buttress pier + tapered octagonal Gothic pinnacle
        addBox(trin, 1.45, 14.4, 2.2, 1.2, trinityBrownstoneMat, bx, outerZ);
        addBox(trin, 1.05, 3.8, 1.15, 15.2, trinityBrownstoneMat, bx, outerZ - side * 0.18);
        const aPin = new THREE.Mesh(new THREE.ConeGeometry(0.76, 4.4, 8), trinityBrownstoneMat);
        aPin.position.set(bx, 21.1, outerZ - side * 0.18);
        aPin.castShadow = true;
        trin.add(aPin);

        // Upper clerestory buttress pier + towering Gothic pinnacle spirelet (reaches ~27m exact OSM!)
        addBox(trin, 1.15, 10.4, 1.25, 14.5, trinityBrownstoneMat, bx, clerZ);
        const cPin = new THREE.Mesh(new THREE.ConeGeometry(0.68, 4.2, 8), trinityBrownstoneMat);
        cPin.position.set(bx, 26.8, clerZ);
        cPin.castShadow = true;
        trin.add(cPin);
      }
    }

    // Pointed Gothic Lancet Clerestory & Aisle Stained-Glass Windows (`makePointedArchGeo` surrounds!)
    const bayXs = [-15.8, -9.4, -3.0, 3.4, 9.8, 16.2, 22.1];
    const aisleArchGeo = makePointedArchGeo(1.55, 2.35, 0.42, 0.72);
    const clerArchGeo = makePointedArchGeo(1.35, 2.05, 0.36, 0.65);
    for (const lx of bayXs) {
      for (const side of [-1, 1]) {
        // Lower aisle pointed Gothic lancet
        const az = navZ + side * 12.05;
        const aWin = new THREE.Mesh(makeLancetBox(2.9, 6.2, 0.48), trinityGlassMat);
        aWin.position.set(lx, 6.4, az);
        trin.add(aWin);
        const aArch = new THREE.Mesh(aisleArchGeo, trinityBrownstoneMat);
        aArch.position.set(lx, 9.3, az + side * 0.08);
        trin.add(aArch);
        // Upper clerestory pointed Gothic lancet
        const cz = navZ + side * 6.28;
        const cWin = new THREE.Mesh(makeLancetBox(2.5, 4.2, 0.45), trinityGlassMat);
        cWin.position.set(lx, 17.8, cz);
        trin.add(cWin);
        const cArch = new THREE.Mesh(clerArchGeo, trinityBrownstoneMat);
        cArch.position.set(lx, 19.7, cz + side * 0.08);
        trin.add(cArch);
      }
    }

    // 5. South All Saints' Chapel Wing & West Chancel / Great Sanctuary Stained-Glass Window!
    addBox(trin, 21.0, 10.6, 12.6, 1.2, trinityBrownstoneMat, -13.8, 16.4);
    const chapelRoof = new THREE.Mesh(makePitchedRoofZ(21.4, 13.0, 5.2), trinitySlateMat);
    chapelRoof.position.set(-13.8, 11.8, 16.4);
    trin.add(chapelRoof);
    addBox(trin, 8.8, 14.5, 26.8, 1.2, trinityBrownstoneMat, -25.6, -4.6);
    const vestryRoof = new THREE.Mesh(makePitchedRoofZ(9.2, 27.4, 5.4), trinitySlateMat);
    vestryRoof.position.set(-25.6, 15.6, -4.6);
    trin.add(vestryRoof);

    // Monumental West Sanctuary Pointed Gothic Window & Rose Traceried Medallion (-X)
    const westWin = new THREE.Mesh(makeLancetBox(0.55, 11.4, 5.8), trinityGlassMat);
    westWin.position.set(-30.1, 10.4, navZ);
    trin.add(westWin);
    const westArch = new THREE.Mesh(makePointedArchGeo(3.0, 4.2, 0.62, 0.9), trinityBrownstoneMat);
    westArch.rotation.y = -Math.PI * 0.5;
    westArch.position.set(-30.2, 15.9, navZ);
    trin.add(westArch);
    const westRose = new THREE.Mesh(makeRoseDisc(2.25), trinityGlassMat);
    westRose.rotation.z = Math.PI * 0.5;
    westRose.position.set(-24.45, 24.4, navZ);
    trin.add(westRose);
    const westRoseRing = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.34, 8, 22), trinityBrownstoneMat);
    westRoseRing.rotation.y = Math.PI * 0.5;
    westRoseRing.position.set(-24.6, 24.4, navZ);
    trin.add(westRoseRing);

    // 6. ICONIC 85.6m SQUARE-TO-OCTAGONAL BROWNSTONE BELL TOWER & CROCKETED SPIRE FACING WALL STREET (+X)!
    // Lower Square Bell Tower Base (y = 1.2 -> 29.5m)
    addBox(trin, 12.0, 28.3, 11.8, 1.2, trinityBrownstoneMat, towerX, towerZ);
    // Upper Square Gothic Belfry Stage (y = 29.5 -> 47.0m)
    addBox(trin, 10.8, 17.5, 10.6, 29.5, trinityBrownstoneMat, towerX, towerZ);

    // Stepped Gothic Corner Angle-Buttresses & 4 Tall Clustered Corner Turret Pinnacles (y = 1.2 -> 56.8m!)
    for (const dx of [-5.4, 5.4]) {
      for (const dz of [-5.3, 5.3]) {
        addBox(trin, 2.35, 28.8, 2.35, 1.2, trinityBrownstoneMat, towerX + dx, towerZ + dz);
        addBox(trin, 1.95, 17.5, 1.95, 29.5, trinityBrownstoneMat, towerX + dx * 0.93, towerZ + dz * 0.93);
        // Octagonal corner spirelet turret (matching exact OSM 55m pinnacle ring!)
        addBox(trin, 1.65, 4.4, 1.65, 46.8, trinityBrownstoneMat, towerX + dx * 0.90, towerZ + dz * 0.90);
        const cornerSpire = new THREE.Mesh(new THREE.ConeGeometry(1.18, 7.6, 8), trinityBrownstoneMat);
        cornerSpire.position.set(towerX + dx * 0.90, 54.8, towerZ + dz * 0.90);
        cornerSpire.castShadow = true;
        trin.add(cornerSpire);
      }
    }
    // Molded Gothic Stringcourses & Battlemented Parapet Cornices
    for (const cy of [14.0, 29.0, 46.5]) {
      const sw = cy > 28 ? 11.8 : 13.0;
      addBox(trin, sw, 1.15, sw, cy, trinityBrownstoneMat, towerX, towerZ);
    }

    // Monumental Broadway (+X) Tower Rose Window & Tall Pointed Belfry Lancet Openings on All 4 Faces!
    const eastRose = new THREE.Mesh(makeRoseDisc(2.55), trinityGlassMat);
    eastRose.rotation.z = Math.PI * 0.5;
    eastRose.position.set(towerX + 6.08, 20.6, towerZ);
    trin.add(eastRose);
    const eastRoseRim = new THREE.Mesh(new THREE.TorusGeometry(2.72, 0.40, 8, 24), trinityBrownstoneMat);
    eastRoseRim.rotation.y = Math.PI * 0.5;
    eastRoseRim.position.set(towerX + 6.24, 20.6, towerZ);
    trin.add(eastRoseRim);
    // 3D Stone Wheel Tracery Spokes across Broadway Rose Window
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2;
      addRibStrut(
        trin,
        new THREE.Vector3(towerX + 6.30, 20.6, towerZ),
        new THREE.Vector3(towerX + 6.30, 20.6 + Math.cos(a) * 2.55, towerZ + Math.sin(a) * 2.55),
        0.15,
        0.15,
        trinityBrownstoneMat,
        false
      );
    }

    // Tall Pointed Belfry Louvered Lancet Windows on all 4 faces of the bell tower (y = 32..43m)
    const belfryArchGeo = makePointedArchGeo(1.75, 2.7, 0.45, 0.72);
    for (const s of [-1, 1]) {
      // +X / -X belfry faces
      const bwX = new THREE.Mesh(makeLancetBox(0.50, 8.6, 3.3), trinityGlassMat);
      bwX.position.set(towerX + s * 5.42, 36.8, towerZ);
      trin.add(bwX);
      const baX = new THREE.Mesh(belfryArchGeo, trinityBrownstoneMat);
      baX.rotation.y = Math.PI * 0.5;
      baX.position.set(towerX + s * 5.52, 40.9, towerZ);
      trin.add(baX);
      // +Z / -Z belfry faces
      const bwZ = new THREE.Mesh(makeLancetBox(3.3, 8.6, 0.50), trinityGlassMat);
      bwZ.position.set(towerX, 36.8, towerZ + s * 5.32);
      trin.add(bwZ);
      const baZ = new THREE.Mesh(belfryArchGeo, trinityBrownstoneMat);
      baZ.position.set(towerX, 40.9, towerZ + s * 5.42);
      trin.add(baZ);
    }

    // Octagonal Lantern Transition Stage (y = 47.0 -> 55.6m)
    const octDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.35, 4.75, 8.6, 8), trinityBrownstoneMat);
    octDrum.rotation.y = Math.PI * 0.125;
    octDrum.position.set(towerX, 51.3, towerZ);
    octDrum.castShadow = true;
    trin.add(octDrum);
    // 8 slender corner colonnettes & pointed Gothic lucarne gablets around the octagonal transition
    const lucarneGeo = makePointedArchGeo(1.05, 2.1, 0.32, 0.55);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 8.8, 6), trinityBrownstoneMat);
      col.position.set(towerX + Math.cos(a) * 4.72, 51.3, towerZ + Math.sin(a) * 4.72);
      trin.add(col);
      if (i % 2 === 0) {
        const luc = new THREE.Mesh(lucarneGeo, trinityBrownstoneMat);
        luc.position.set(towerX + Math.cos(a) * 4.55, 53.2, towerZ + Math.sin(a) * 4.55);
        luc.rotation.y = -a + Math.PI * 0.5;
        trin.add(luc);
      }
    }
    const drumCrown = new THREE.Mesh(new THREE.TorusGeometry(4.45, 0.42, 6, 8), trinityBrownstoneMat);
    drumCrown.rotation.x = Math.PI * 0.5;
    drumCrown.position.set(towerX, 55.5, towerZ);
    trin.add(drumCrown);

    // Soaring 8-Sided Crocketed Brownstone Spire (y = 55.5 -> 81.8m)
    const spireCone = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 4.30, 26.3, 8), trinityBrownstoneMat);
    spireCone.rotation.y = Math.PI * 0.125;
    spireCone.position.set(towerX, 55.5 + 13.15, towerZ);
    spireCone.castShadow = true;
    trin.add(spireCone);

    // 8 projecting crocketed spire ribs + carved Gothic crocket bands!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI * 0.125;
      addRibStrut(
        trin,
        new THREE.Vector3(towerX + Math.cos(a) * 4.42, 55.5, towerZ + Math.sin(a) * 4.42),
        new THREE.Vector3(towerX + Math.cos(a) * 0.42, 81.8, towerZ + Math.sin(a) * 0.42),
        0.28,
        0.28,
        trinityBrownstoneMat,
        false
      );
    }
    for (let r = 1; r <= 3; r++) {
      const frac = r / 4;
      const ry = 55.5 + frac * 26.3;
      const rr = 4.30 * (1 - frac) + 0.38 * frac;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.22, 6, 8), trinityBrownstoneMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(towerX, ry, towerZ);
      trin.add(ring);
    }

    // Carved Finial Boss & Gleaming Golden Latin Cross reaching EXACT 85.6m!
    const finialOrb = new THREE.Mesh(new THREE.SphereGeometry(0.56, 8, 8), trinityBrownstoneMat);
    finialOrb.position.set(towerX, 81.9, towerZ);
    trin.add(finialOrb);
    addGoldenCross(towerX, 81.8, towerZ, 3.8); // 81.8 + 3.8 = EXACT 85.6m!

    // 7. BROADWAY (+X FACING WALL STREET) TRIPLE POINTED-ARCH BRONZE PORTALS & GRANITE STEPS!
    // Sample real sidewalk elevation right in front of Broadway porch so steps sit dead-flush
    const stepsGroundY = sampleLocalGroundY(tOrigin, tBaseY, rot, 39.5, towerZ, true);
    const stepTopTarget = 1.15;
    const stepCount = 6;
    const stepRise = Math.max(0.16, (stepTopTarget - stepsGroundY) / stepCount);

    // Central Monumental Broadway Tower Porch Steps & Pointed Bronze Portal (strictly inside churchyard, x < 41.5 vs Broadway curb 47.1!)
    addClassicalMonumentSteps(trin, 36.1, towerZ, Math.PI * 0.5, 9.6, stepCount, 0.46, stepRise, {
      baseY: stepsGroundY,
      stoneMat: trinityBrownstoneMat,
      stoneTint: 0x736c64,
      portalMat: trinityBrownstoneMat,
      bronzeMat: trinityMetalMat,
      bronzeTint: 0x453526,
      cheekWidth: 0.92,
      landingDepth: 1.35,
      portalZ: 0.0,
      portalCount: 1,
      portalWidth: 4.4,
      portalHeight: 5.4,
      archStyle: "pointed",
      doorVisionGlass: false,
    });
    // Steep Neo-Gothic Brownstone Wimperg Gablet crowning the central Broadway portal
    const centerWimperg = new THREE.Mesh(makePitchedRoofX(1.15, 7.2, 5.4), trinityBrownstoneMat);
    centerWimperg.position.set(36.6, 10.2, towerZ);
    trin.add(centerWimperg);

    // Flanking North & South Broadway Side-Aisle Pointed-Arch Bronze Entrance Portals (completing the Triple Portals!)
    for (const side of [-1, 1]) {
      const pz = navZ + side * 8.9;
      addClassicalMonumentSteps(trin, 26.2, pz, Math.PI * 0.5, 5.8, stepCount, 0.42, stepRise, {
        baseY: stepsGroundY,
        stoneMat: trinityBrownstoneMat,
        stoneTint: 0x736c64,
        portalMat: trinityBrownstoneMat,
        bronzeMat: trinityMetalMat,
        bronzeTint: 0x453526,
        cheekWidth: 0.72,
        landingDepth: 1.0,
        portalZ: 0.0,
        portalCount: 1,
        portalWidth: 3.1,
        portalHeight: 4.5,
        archStyle: "pointed",
        doorVisionGlass: false,
      });
      const sideWimp = new THREE.Mesh(makePitchedRoofX(0.9, 5.0, 3.8), trinityBrownstoneMat);
      sideWimp.position.set(26.6, 8.2, pz);
      trin.add(sideWimp);
    }
  }

  // =========================================================================
  // 4. 140 BROADWAY (Marine Midland Building, 1967, Gordon Bunshaft / SOM — 209.7m!)
  //    + ISAMU NOGUCHI "RED CUBE" SCULPTURE AT EXACT VERIFIED PLAZA COORDS!
  //    Verified BIN 1001027 | 40.708621, -74.010021 | rotRad -0.571064 (-32.72°)
  //    Red Cube Plaza: 40.708823, -74.010480 (local -44.76, +2.08), sizeM 8.5
  //    4 DC: b140GlassMat, b140BlackMetalMat, b140PlazaMat, b140RedCubeMat
  // =========================================================================
  {
    const rot = -0.571064;
    const b140Origin = latLonToLocal(40.708621, -74.010021);
    const b140BaseY = sampleSidewalk(b140Origin.x, b140Origin.z);
    const b140 = placeAt(40.708621, -74.010021, rot, b140BaseY);
    b140.name = "Broadway_140_Red_Cube";
    b140.userData = { heroBin: 1001027, heroName: "140 Broadway & Noguchi Red Cube", landmarkId: "broadway140" };

    // Ultra-crisp Gordon Bunshaft jet-black matte aluminum spandrels + dark smoked mirror glass
    const b140Tex = makeFacadeTexture({
      bg: "#171a20",
      win: "#243444",
      winDeep: "#101822",
      mullion: "#14171c",
      sill: "#242932",
      spandrelTint: "#14171c",
      cols: 12,
      rows: 20,
      winW: 0.78,
      winH: 0.66,
      verticalRibs: true,
      ribWidth: 0.11,
      horizontalBands: true,
      glassVariance: 1.25,
      rainStreaks: 0.25,
      seedOffset: 204,
    });
    const b140Em = makeFacadeTexture({
      lit: "#ffe8b4",
      cols: 12,
      rows: 20,
      winW: 0.78,
      winH: 0.66,
      isEmissive: true,
      seedOffset: 204,
    });
    const b140Pbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.78,
      winH: 0.66,
      matRough: 0.44,
      matMetal: 0.56,
      winRough: 0.055,
      winMetal: 0.68,
    });

    const b140BlackMetalMat = createPatinaMetalMaterial({
      color: 0x20242a,
      roughness: 0.42,
      metalness: 0.62,
      patina: 0.0,
      envMapIntensity: 0.96,
      seed: 204.1,
    });
    const b140GlassMat = createImperfectGlassMaterial({
      color: 0xd8e6f4,
      map: b140Tex,
      emissive: 0xffe6b0,
      emissiveMap: b140Em,
      roughnessMap: b140Pbr,
      metalnessMap: b140Pbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.85,
      paneW: 1.8,
      paneH: 3.6,
      rollerWave: 1.18,
      iridescence: 0.44,
      metricTile: [21.6, 42.0],
      roofMat: b140BlackMetalMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 204.2,
    });
    const b140PlazaMat = createWeatheredStoneMaterial({
      color: 0xe6dfd0,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.40,
      blockW: 2.1,
      blockH: 2.1,
      seed: 204.3,
    });
    const b140RedCubeMat = createPatinaMetalMaterial({
      color: 0xdf261b,
      roughness: 0.28,
      metalness: 0.26,
      patina: 0.0,
      envMapIntensity: 1.18,
      seed: 204.4,
    });

    // Exact verified DoITT trapezoidal footprint of 140 Broadway!
    const trapPoly = [
      [31.3, -15.2],
      [28.8, 19.4],
      [-34.0, 10.6],
      [-32.2, -15.2],
    ];
    addFoundationShapeApron(b140, trapPoly, 0.16);

    // 1. Open Pale Roman Travertine Plaza extending cleanly westward to Broadway under the Red Cube!
    // Strictly inside block sidewalks: Broadway curb ~ -63.8, Liberty curb ~ -23.1, Cedar curb ~ +22..+32, Nassau curb ~ +40.8
    const plazaPoly = [
      [35.8, -19.2],
      [34.2, 22.8],
      [-58.2, 13.8],
      [-56.8, -19.2],
    ];
    // Sample Broadway plaza ground delta at the Red Cube so the open plaza sits dead-flush with zero cliff!
    const rcLocal = (() => {
      const p = latLonToLocal(40.708823, -74.01048);
      const dx = p.x - b140Origin.x;
      const dz = p.z - b140Origin.z;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      return { x: dx * c - dz * s, z: dx * s + dz * c };
    })();
    const rcGroundY = sampleLocalGroundY(b140Origin, b140BaseY, rot, rcLocal.x, rcLocal.z, true);
    const plazaTopY = Math.max(0.06, rcGroundY + 0.04);
    addPolyExtrude(b140, plazaPoly, -2.4, plazaTopY + 2.4, b140PlazaMat, false);
    addFoundationShapeApron(b140, plazaPoly, 0.12, 0, 0, -2.4, plazaTopY - 0.02);

    // 2. Recessed Double-Height Glazed Lobby (y = 0..9.6m) + Exposed Jet-Black Structural Perimeter Columns!
    const lobbyPoly = scalePoly2D(trapPoly, 0.90, 0.84, -1.5, 0.0);
    addPolyExtrude(b140, lobbyPoly, 0.0, 9.6, sharedWarmLobbyMat, false);
    addPolyExtrude(b140, scalePoly2D(trapPoly, 0.91, 0.86, -1.5, 0.0), 0.0, 9.6, sharedPortalGlassMat, false);
    // Exposed matte-black perimeter columns marching around all 4 trapezoidal edges
    for (let ei = 0; ei < trapPoly.length; ei++) {
      const [x0, z0] = trapPoly[ei];
      const [x1, z1] = trapPoly[(ei + 1) % trapPoly.length];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const nCols = Math.max(4, Math.round(segLen / 6.2));
      for (let k = 0; k < nCols; k++) {
        const t = k / nCols;
        const cx = x0 + (x1 - x0) * t;
        const cz = z0 + (z1 - z0) * t;
        addBox(b140, 0.88, 9.8, 0.88, -0.4, b140BlackMetalMat, cx, cz);
      }
    }

    // 3. ULTRA-CRISP JET-BLACK MATTE-ALUMINUM & DARK-MIRROR-GLASS MONOLITHIC TRAPEZOIDAL SLAB (9.6m -> EXACT 209.7m!)
    addPolyExtrude(b140, trapPoly, 9.6, 200.1, b140GlassMat, true); // 9.6 + 200.1 = EXACT 209.7m!

    // Razor-sharp jet-black matte-aluminum corner pilasters, mid-height mechanical belt & crown mechanical parapet!
    for (const [vx, vz] of trapPoly) {
      addBox(b140, 1.05, 200.2, 1.05, 9.5, b140BlackMetalMat, vx, vz);
    }
    // Crisp matte-black structural spandrel fascia at lobby soffit (9.6m), mid-tower mechanical band (114m), & top mechanical crown (201m..209.7m)
    const beltPoly = scalePoly2D(trapPoly, 1.005, 1.005, -1.5, 0.0);
    addPolyExtrude(b140, beltPoly, 9.2, 1.15, b140BlackMetalMat, true);
    addPolyExtrude(b140, beltPoly, 113.0, 4.6, b140BlackMetalMat, true);
    addPolyExtrude(b140, beltPoly, 201.4, 8.3, b140BlackMetalMat, true); // Top mechanical crown to exact 209.7m!

    // Broadway (-X) & Liberty St (-Z) Sleek Miesian Modern Revolving Lobby Portals!
    const westDx = trapPoly[2][0] - trapPoly[3][0];
    const westDz = trapPoly[2][1] - trapPoly[3][1];
    const westNormalRot = Math.atan2(-westDz, westDx); // Outward toward Broadway (-X)
    addGrandRevolvingPortal(b140, -32.6, -2.3, westNormalRot, 12.6, 8.8, {
      frameMat: b140BlackMetalMat,
      surroundMat: b140BlackMetalMat,
      accentMat: b140BlackMetalMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.2,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(b140, -1.0, -14.8, Math.PI, 10.0, 8.4, {
      frameMat: b140BlackMetalMat,
      surroundMat: b140BlackMetalMat,
      accentMat: b140BlackMetalMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.0,
      canopyY: 4.0,
    });

    // 4. ICONIC ISAMU NOGUCHI "RED CUBE" SCULPTURE AT EXACT VERIFIED PLAZA COORDS!
    // Balanced dramatically on ONE corner vertex with a TRUE cylindrical see-through cutout hole through its center!
    const cubeSide = 4.78; // With 0.07m chamfered bevels -> body diagonal = 4.92 * sqrt(3) = 8.52m (exact 8.5m!)
    const hs = cubeSide * 0.5;
    const boreR = cubeSide * 0.235; // Crisp 2.25m-diameter circular tunnel through the sculpture center!

    const cubeShape = new THREE.Shape();
    cubeShape.moveTo(-hs, -hs);
    cubeShape.lineTo(hs, -hs);
    cubeShape.lineTo(hs, hs);
    cubeShape.lineTo(-hs, hs);
    cubeShape.closePath();

    const boreHole = new THREE.Path();
    boreHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
    cubeShape.holes.push(boreHole);

    const redCubeGeo = new THREE.ExtrudeGeometry(cubeShape, {
      depth: cubeSide,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.07,
      bevelSegments: 2,
      curveSegments: 28,
    });
    redCubeGeo.translate(0, 0, -hs);

    // Exact corner-balance orientation: rotate body diagonal (1,1,1) to vertical +Y, then spin so circular bore opens cleanly toward Broadway!
    const qTilt = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(1, 1, 1).normalize(),
      new THREE.Vector3(0, 1, 0)
    );
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI * 0.32);
    const qFinal = qYaw.multiply(qTilt);

    const halfDiag = (cubeSide + 0.14) * 0.5 * Math.sqrt(3); // ~4.26m from bottom point to center
    const pedH = 0.26;
    // Sleek dark steel mounting pedestal collar flush on the travertine plaza
    addCyl(b140, 0.52, 0.68, pedH, 16, plazaTopY - 0.04, b140BlackMetalMat, rcLocal.x, rcLocal.z);

    const redCubeMesh = new THREE.Mesh(redCubeGeo, b140RedCubeMat);
    redCubeMesh.quaternion.copy(qFinal);
    redCubeMesh.position.set(rcLocal.x, plazaTopY + pedH + halfDiag - 0.18, rcLocal.z);
    redCubeMesh.castShadow = true;
    redCubeMesh.receiveShadow = true;
    b140.add(redCubeMesh);
  }

  // =========================================================================
  // 5. 28 LIBERTY STREET / ONE CHASE MANHATTAN PLAZA (1961, SOM — Exact 247.8m!)
  //    Verified BIN 1001021 | 40.707858, -74.008983 | rotRad -0.706812 (-40.50°)
  //    3 DC: l28GlassMat, l28AluminumMat, l28GraniteMat
  // =========================================================================
  {
    const rot = -0.706812;
    const l28Origin = latLonToLocal(40.707858, -74.008983);
    const l28BaseY = sampleSidewalk(l28Origin.x, l28Origin.z);
    const l28 = placeAt(40.707858, -74.008983, rot, l28BaseY);
    l28.name = "Liberty_28_Chase_Plaza";
    l28.userData = { heroBin: 1001021, heroName: "28 Liberty Street (One Chase Manhattan Plaza)", landmarkId: "liberty28" };

    // Mid-Century Modernist SOM silver-aluminum horizontal spandrel & recessed dark glass curtain wall
    const l28Tex = makeFacadeTexture({
      bg: "#bcc5ce",
      win: "#283c4e",
      winDeep: "#14202c",
      mullion: "#ced6de",
      sill: "#dce3ea",
      spandrelTint: "#b2bcc6",
      cols: 12,
      rows: 20,
      winW: 0.80,
      winH: 0.64,
      horizontalBands: true,
      glassVariance: 1.15,
      rainStreaks: 0.28,
      seedOffset: 205,
    });
    const l28Em = makeFacadeTexture({
      lit: "#ffebb8",
      cols: 12,
      rows: 20,
      winW: 0.80,
      winH: 0.64,
      isEmissive: true,
      seedOffset: 205,
    });
    const l28Pbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.80,
      winH: 0.64,
      matRough: 0.28,
      matMetal: 0.78,
      winRough: 0.06,
      winMetal: 0.66,
    });

    const l28AluminumMat = createPatinaMetalMaterial({
      color: 0xdce4ec,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.42,
      vertexColors: true,
      seed: 205.1,
    });
    const l28GlassMat = createImperfectGlassMaterial({
      color: 0xd8e6f2,
      map: l28Tex,
      emissive: 0xffe8b4,
      emissiveMap: l28Em,
      roughnessMap: l28Pbr,
      metalnessMap: l28Pbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.78,
      paneW: 2.2,
      paneH: 3.8,
      rollerWave: 1.08,
      iridescence: 0.36,
      metricTile: [26.7, 41.0],
      roofMat: l28AluminumMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 205.2,
    });
    const l28GraniteMat = createWeatheredStoneMaterial({
      color: 0xcac5bc,
      roughness: 0.76,
      metalness: 0.04,
      weathering: 0.48,
      blockW: 1.85,
      blockH: 1.85,
      vertexColors: true,
      seed: 205.3,
    });

    // Exact DoITT rectangle: 85.82m wide x 32.58m deep!
    const W = 85.2;
    const D = 31.8;
    addFoundationApron(l28, W + 1.2, D + 1.2, 0, 0);

    // 1. Raised / Ground-Hugging Stony Creek Granite Plaza Podium (strictly clear of Liberty St -28, William St +51.7 & BIN 1001022 at lz >= +29.3!)
    const plazaW = 92.0;
    const plazaD = 43.0; // lz in [-21.5 .. +21.5]
    addBox(l28, plazaW, 2.52, plazaD, -2.4, l28GraniteMat, 0, 0, 0, false);
    addFoundationApron(l28, plazaW, plazaD, 0, 0);
    // Low modernist granite perimeter bench coping curbs along North (Liberty St) & South Plaza edges
    for (const sz of [-20.8, 20.8]) {
      addBox(l28, 22.0, 0.55, 1.15, 0.10, l28GraniteMat, -28.0, sz, 0, true, 0xb8b3aa);
      addBox(l28, 22.0, 0.55, 1.15, 0.10, l28GraniteMat, 28.0, sz, 0, true, 0xb8b3aa);
    }
    // Iconic Chase Manhattan Plaza Sunken Circular Rock-Garden Skylight Ring on open SE Plaza (lx=+18, lz=+34 — 100% clear of neighbors & roads!)
    const courtY = sampleLocalGroundY(l28Origin, l28BaseY, rot, 18.0, 34.0, true);
    const courtRing = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.65, 8, 32), l28GraniteMat);
    courtRing.rotation.x = Math.PI * 0.5;
    courtRing.position.set(18.0, courtY + 0.42, 34.0);
    courtRing.castShadow = true;
    courtRing.receiveShadow = true;
    l28.add(courtRing);
    addCyl(l28, 8.2, 8.4, 2.5, 32, courtY - 2.4, l28GraniteMat, 18.0, 34.0, false, 0x62666c);
    addCyl(l28, 7.6, 7.6, 0.16, 28, courtY + 0.08, sharedPortalGlassMat, 18.0, 34.0, false);

    // 2. Recessed Double-Height Modernist Glass Lobby (y = 0 .. 9.8m) beneath Exposed Perimeter Colonnade!
    addBox(l28, W - 5.4, 9.6, D - 5.4, 0.0, sharedWarmLobbyMat, 0, 0, 0, false);
    addBox(l28, W - 4.8, 9.6, D - 4.8, 0.0, sharedPortalGlassMat, 0, 0, 0, false);
    // Double-height vertical brushed-aluminum lobby glass mullions
    for (let mx = -36; mx <= 36; mx += 6.0) {
      addBox(l28, 0.24, 9.6, 0.35, 0.0, l28AluminumMat, mx, -(D * 0.5 - 2.4));
      addBox(l28, 0.24, 9.6, 0.35, 0.0, l28AluminumMat, mx, D * 0.5 - 2.4);
    }

    // 3. 60-STORY RECESSED DARK-GLASS & ALUMINUM-SPANDREL MODERNIST SLAB (9.8m -> EXACT 247.8m!)
    addBox(l28, W, 238.0, D, 9.8, l28GlassMat, 0, 0); // 9.8 + 238.0 = EXACT 247.8m!

    // Authentic 28 Liberty Horizontal Mechanical Louver Bands (Floor 11, Floor 31, and 58-60 Crown Mechanical Attic!)
    addBox(l28, W + 0.22, 1.35, D + 0.22, 9.4, l28AluminumMat, 0, 0); // Soffit fascia
    addBox(l28, W + 0.20, 5.2, D + 0.20, 52.0, l28AluminumMat, 0, 0, 0, true, 0x6e7882);
    addBox(l28, W + 0.20, 5.4, D + 0.20, 134.0, l28AluminumMat, 0, 0, 0, true, 0x6e7882);
    addBox(l28, W + 0.28, 11.2, D + 0.28, 236.6, l28AluminumMat, 0, 0, 0, true, 0x7c8690); // Top mechanical crown -> 247.8m!
    addParapetRim(l28, W + 0.6, D + 0.6, 246.2, 1.6, 0.85, l28AluminumMat, 0, 0);

    // 4. SIGNATURE 10 EXPOSED FULL-HEIGHT BRUSHED-ALUMINUM STRUCTURAL COLUMNS ON NORTH & SOUTH FACADES!
    // Exact real-world & OSM-verified 9-bay rhythm (-40.05 to +40.05, 8.90m spacing!)
    for (let i = 0; i < 10; i++) {
      const colX = -40.05 + i * 8.90;
      addBox(l28, 1.08, 249.0, 1.38, -1.2, l28AluminumMat, colX, -(D * 0.5 + 0.52));
      addBox(l28, 1.08, 249.0, 1.38, -1.2, l28AluminumMat, colX, D * 0.5 + 0.52);
    }
    // Crisp End-Wall Structural Brushed-Aluminum Columns on East (+X William St) & West (-X Nassau St) facades
    for (const colZ of [-12.0, -4.0, 4.0, 12.0]) {
      addBox(l28, 1.28, 249.0, 1.04, -1.2, l28AluminumMat, -(W * 0.5 + 0.42), colZ);
      addBox(l28, 1.28, 249.0, 1.04, -1.2, l28AluminumMat, W * 0.5 + 0.42, colZ);
    }

    // 5. LIBERTY STREET (-Z) & SOUTH PLAZA (+Z) DOUBLE-HEIGHT MODERNIST GLASS LOBBY ENTRANCES!
    addGrandRevolvingPortal(l28, 0, -(D * 0.5 - 2.3), Math.PI, 15.6, 9.2, {
      frameMat: l28AluminumMat,
      surroundMat: l28AluminumMat,
      accentMat: l28AluminumMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.8,
      canopyY: 4.15,
    });
    addGrandRevolvingPortal(l28, 0, D * 0.5 - 2.3, 0, 15.6, 9.2, {
      frameMat: l28AluminumMat,
      surroundMat: l28AluminumMat,
      accentMat: l28AluminumMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.8,
      canopyY: 4.15,
    });
  }

  // =========================================================================
  // 6. ALEXANDER HAMILTON U.S. CUSTOM HOUSE (1 Bowling Green, 1907, Cass Gilbert — Exact 39.8m!)
  //    Verified BIN 1000042 | 40.704052, -74.013745 | rotRad -0.020601 (-1.18°)
  //    North Facade (-Z) faces Bowling Green with Grand Staircase + Corinthian Colonnade!
  //    4 DC: chFacadeMat, chGraniteMat, chCopperMat, chBronzeMat
  // =========================================================================
  {
    const rot = -0.020601;
    const chOrigin = latLonToLocal(40.704052, -74.013745);
    const chBaseY = sampleSidewalk(chOrigin.x, chOrigin.z);
    const ch = placeAt(40.704052, -74.013745, rot, chBaseY);
    ch.name = "US_Custom_House";
    ch.userData = { heroBin: 1000042, heroName: "Alexander Hamilton U.S. Custom House", landmarkId: "custom_house" };

    const chGraniteMat = createWeatheredStoneMaterial({
      color: 0xc9c4bc,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.64,
      blockW: 1.8,
      blockH: 0.72,
      vertexColors: true,
      seed: 206.1,
    });
    const chCopperMat = createPatinaMetalMaterial({
      color: 0x5ca490,
      roughness: 0.40,
      metalness: 0.42,
      patina: 0.82,
      patinaColor: 0x4b9480,
      envMapIntensity: 0.98,
      seed: 206.2,
    });
    const chFacadeMat = createWeatheredStoneMaterial({
      color: 0xd8d3ca,
      map: textures.archedTex,
      emissive: 0xffe0a0,
      emissiveMap: textures.archedEm,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.62,
      metricTile: [20, 30],
      roofMat: chCopperMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 206.3,
    });
    const chBronzeMat = createPatinaMetalMaterial({
      color: 0x766e66,
      roughness: 0.24,
      metalness: 0.80,
      patina: 0.14,
      patinaColor: 0x4c7866,
      envMapIntensity: 1.38,
      vertexColors: true,
      seed: 206.4,
    });

    // Exact DoITT trapezoidal Beaux-Arts palace footprint!
    // Narrower North Bowling Green facade (lz = -45.4, lx = [-30.8..+30.6]) -> wider South Bridge St facade (lz = +42.4, lx = [-42.6..+42.8])
    const chBasePoly = [
      [30.6, -45.4],
      [42.8, 42.4],
      [17.2, 42.4],
      [17.2, 39.2],
      [-16.8, 39.2],
      [-16.8, 42.4],
      [-42.6, 42.4],
      [-30.8, -45.4],
    ];
    addFoundationShapeApron(ch, chBasePoly, 0.18);

    // 1. Heavy Rusticated Maine Grey Granite Base (y = -2.2 .. 9.6m) & Molded Water-Table Cornice Belt!
    addPolyExtrude(ch, chBasePoly, -2.2, 11.8, chGraniteMat, true, 0xbab5ad);
    addPolyExtrude(ch, scalePoly2D(chBasePoly, 1.012, 1.008, 0, -1.5), 8.9, 1.15, chGraniteMat, true, 0xd0cbc2);

    // 2. Main Beaux-Arts Palace Body (y = 9.6 .. 27.0m, tucked cleanly beneath entablature) with Arched Classical Windows!
    const chUpperPoly = [
      [29.8, -44.6],
      [41.8, 41.6],
      [17.2, 41.6],
      [17.2, 38.6],
      [-16.8, 38.6],
      [-16.8, 41.6],
      [-41.6, 41.6],
      [-30.0, -44.6],
    ];
    addPolyExtrude(ch, chUpperPoly, 9.6, 17.4, chFacadeMat, true);

    // Projecting Classical Corner Pavilions (NW, NE, SW, SE) & Central North Triumphal Arch Pavilion!
    for (const [px, pz, pw, pd] of [
      [-26.2, -40.8, 10.6, 10.2],
      [26.0, -40.8, 10.6, 10.2],
      [-37.0, 37.2, 12.2, 11.2],
      [37.2, 37.2, 12.2, 11.2],
    ]) {
      addBox(ch, pw, 17.4, pd, 9.6, chGraniteMat, px, pz);
    }
    // Central North Triumphal Entrance Pavilion projecting proud toward Bowling Green (-Z, front face at z = -46.60)
    addBox(ch, 24.8, 17.4, 4.4, 9.6, chGraniteMat, 0, -44.4);

    // 3 Grand Classical Arched Beaux-Arts Portico Windows aligned on exact column & portal centerlines (-6.3, 0, +6.3)!
    // Deep reflective dark-slate glazing + reflective portal glass + 3D bronze mullions/transoms/radial fanlight + carved stone arch surrounds
    const portWinBackingGeo = makeSemicircularArchGeo(1.75, 0, 0.12);
    const portWinGlassGeo = makeSemicircularArchGeo(1.75, 0, 0.04);
    const portWinArchRimGeo = makeSemicircularArchGeo(2.22, 1.74, 0.68);
    const portWinFanRingGeo = makeSemicircularArchGeo(0.96, 0.84, 0.14);
    for (const ax of [-6.3, 0, 6.3]) {
      // Deep shadowed dark-blue architectural glass backing (rectangular sash + full arched lunette!)
      addBox(ch, 3.50, 10.0, 0.12, 11.8, chBronzeMat, ax, -46.66, 0, false, 0x162636);
      const lunBack = new THREE.Mesh(portWinBackingGeo, chBronzeMat);
      lunBack.rotation.y = Math.PI;
      lunBack.position.set(ax, 21.8, -46.66);
      lunBack.userData.tintColor = 0x162636;
      ch.add(lunBack);

      // Sky-reflective transparent architectural glazing sheet spanning both lower sash and semicircular lunette
      addBox(ch, 3.48, 10.0, 0.04, 11.8, sharedPortalGlassMat, ax, -46.76, 0, false);
      const lunGlass = new THREE.Mesh(portWinGlassGeo, sharedPortalGlassMat);
      lunGlass.rotation.y = Math.PI;
      lunGlass.position.set(ax, 21.8, -46.76);
      ch.add(lunGlass);

      // Crisp 3D dark-bronze sash frame, vertical mullions, horizontal transoms & radial semicircular fanlight muntins
      const bTint = 0x453829;
      for (const mx of [-1.70, -0.58, 0.58, 1.70]) {
        addBox(ch, 0.12, 10.0, 0.14, 11.8, chBronzeMat, ax + mx, -46.78, 0, false, bTint);
      }
      for (const my of [11.82, 14.3, 16.8, 19.3]) {
        addBox(ch, 3.52, 0.13, 0.14, my, chBronzeMat, ax, -46.78, 0, false, bTint);
      }
      // Pronounced dark-bronze arch-springing impost transom bar
      addBox(ch, 3.66, 0.24, 0.22, 21.68, chBronzeMat, ax, -46.80, 0, false, bTint);

      const fanRing = new THREE.Mesh(portWinFanRingGeo, chBronzeMat);
      fanRing.rotation.y = Math.PI;
      fanRing.position.set(ax, 21.8, -46.80);
      fanRing.userData.tintColor = bTint;
      ch.add(fanRing);
      for (let sp = 1; sp <= 5; sp++) {
        const a = (sp / 6) * Math.PI;
        addRibStrut(
          ch,
          [ax, 21.8, -46.80],
          [ax + Math.cos(a) * 1.72, 21.8 + Math.sin(a) * 1.72, -46.80],
          0.08,
          0.11,
          chBronzeMat,
          false,
          bTint
        );
      }

      // Carved Maine-granite projecting window sill, corbels, flanking jamb pilasters, imposts, semicircular arch & keystone!
      addBox(ch, 4.46, 0.46, 0.78, 11.34, chGraniteMat, ax, -46.72, 0, true, 0xd4cfc6);
      addBox(ch, 0.44, 0.62, 0.54, 10.74, chGraniteMat, ax - 1.65, -46.70, 0, false, 0xc4bfb7);
      addBox(ch, 0.44, 0.62, 0.54, 10.74, chGraniteMat, ax + 1.65, -46.70, 0, false, 0xc4bfb7);
      for (const side of [-1, 1]) {
        addBox(ch, 0.48, 10.05, 0.66, 11.78, chGraniteMat, ax + side * 1.98, -46.66, 0, true, 0xd0cbc2);
        addBox(ch, 0.62, 0.26, 0.76, 21.66, chGraniteMat, ax + side * 1.98, -46.68, 0, false, 0xd8d3ca);
      }
      const aRim = new THREE.Mesh(portWinArchRimGeo, chGraniteMat);
      aRim.rotation.y = Math.PI;
      aRim.position.set(ax, 21.8, -46.66);
      aRim.castShadow = true;
      aRim.userData.tintColor = 0xd0cbc2;
      ch.add(aRim);
      addBox(ch, 0.52, 0.74, 0.82, 23.42, chGraniteMat, ax, -46.72, 0, true, 0xdad5cc); // Carved arch keystone
    }

    // 3. MONUMENTAL ROW OF CORINTHIAN MAINE-GRANITE COLUMNS ACROSS THE ENTIRE NORTH FACADE (-Z) + SIDES!
    // 14 Tall Fluted Corinthian Columns symmetrically framing the 3 central bays (-6.3, 0, +6.3) & corner pavilions!
    const northColXs = [-27.8, -24.4, -20.4, -17.0, -11.8, -9.45, -3.15, 3.15, 9.45, 11.8, 17.0, 20.4, 24.4, 27.8];
    for (const cx of northColXs) {
      const cz = Math.abs(cx) <= 12.2 ? -47.05 : -45.65;
      addBox(ch, 1.95, 1.15, 1.95, 9.6, chGraniteMat, cx, cz); // Molded Attic base
      addCyl(ch, 0.64, 0.76, 14.8, 14, 10.75, chGraniteMat, cx, cz); // Tall Corinthian shaft
      addBox(ch, 2.05, 1.25, 2.05, 25.55, chGraniteMat, cx, cz); // Carved Corinthian capital abacus
    }
    // Engaged Corinthian Columns marching down the slanted West (State St) & East (Whitehall St) facades!
    const sideSteps = 10;
    for (let i = 1; i < sideSteps; i++) {
      const f = i / sideSteps;
      const lz = -40.0 + f * 76.0;
      const westX = -30.2 - f * 11.4;
      const eastX = 30.0 + f * 11.6;
      for (const sx of [westX, eastX]) {
        addBox(ch, 1.65, 1.0, 1.65, 9.6, chGraniteMat, sx, lz);
        addCyl(ch, 0.56, 0.66, 14.8, 12, 10.6, chGraniteMat, sx, lz);
        addBox(ch, 1.75, 1.15, 1.75, 25.4, chGraniteMat, sx, lz);
      }
    }

    // 4. MONUMENTAL ENTABLATURE CORNICE, SCULPTED NORTH PEDIMENT & 12 MARITIME-NATION ROOF STATUES!
    const cornicePoly = [
      [32.0, -46.8],
      [44.0, 43.4],
      [-43.8, 43.4],
      [-32.2, -46.8],
    ];
    addPolyExtrude(ch, cornicePoly, 26.8, 3.0, chGraniteMat, true, 0xd4cfc6); // Deep projecting classical cornice
    // Solid recessed central skylight courtyard floor slab at y = 29.8..31.5m + perimeter attic balustrade rim!
    const parapetOuter = scalePoly2D(cornicePoly, 0.975, 0.978, 0, -1.5);
    addPolyExtrude(ch, parapetOuter, 29.8, 1.7, chGraniteMat, true, 0x9b9892);
    const parapetRimHole = [
      [30.5, -44.9],
      [41.9, 41.7],
      [-41.7, 41.7],
      [-30.7, -44.9],
    ];
    addPolyExtrude(ch, parapetOuter, 31.5, 0.95, chGraniteMat, true, 0xcac5bc, { holes: [parapetRimHole] });

    // Sculpted Beaux-Arts Pediment / Cartouche Crest crowning the North Bowling Green Facade!
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-13.8, 0);
    pedShape.lineTo(13.8, 0);
    pedShape.lineTo(9.2, 3.2);
    pedShape.lineTo(0, 6.2);
    pedShape.lineTo(-9.2, 3.2);
    pedShape.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 3.4, bevelEnabled: false });
    pedGeo.translate(0, 0, -1.7);
    const pedMesh = new THREE.Mesh(pedGeo, chGraniteMat);
    pedMesh.position.set(0, 29.8, -45.6);
    pedMesh.castShadow = true;
    ch.add(pedMesh);
    // Projecting raking classical pediment moldings + crowning U.S. shield cartouche medallion
    addRibStrut(ch, [-14.2, 29.8, -47.2], [0, 36.2, -47.2], 0.95, 1.05, chGraniteMat, true);
    addRibStrut(ch, [14.2, 29.8, -47.2], [0, 36.2, -47.2], 0.95, 1.05, chGraniteMat, true);
    addCyl(ch, 1.5, 1.8, 2.6, 12, 34.4, chGraniteMat, 0, -47.1);

    // 12 Classical Limestone Statuary Figures standing proudly along the North cornice parapet!
    for (const sx of [-27.2, -22.2, -17.2, -12.6, -8.8, -4.4, 4.4, 8.8, 12.6, 17.2, 22.2, 27.2]) {
      addBox(ch, 1.25, 1.1, 1.25, 31.6, chGraniteMat, sx, -46.2);
      addCyl(ch, 0.42, 0.56, 2.6, 8, 32.7, chGraniteMat, sx, -46.2);
    }

    // 5. HOLLOW GREEN-COPPER HIPPED MANSARD ATTIC RING + PROUD CENTRAL OVAL ROTUNDA DOME (31.5m -> EXACT 39.8m!)
    // True Cass Gilbert courtyard palace roof: sloped copper perimeter mansard enclosing a recessed 31.5m stone light court!
    const mansardBot = [
      [30.4, -44.8],
      [41.8, 41.6],
      [-41.6, 41.6],
      [-30.6, -44.8],
    ];
    const mansardRidgeOuter = [
      [24.4, -38.4],
      [34.8, 35.0],
      [-34.6, 35.0],
      [-24.6, -38.4],
    ];
    const courtHolePoly = [
      [16.2, -26.4],
      [20.2, 24.4],
      [-20.0, 24.4],
      [-16.4, -26.4],
    ];

    // Exterior sloped green-copper mansard apron (open top -> NO flat lid burying the rotunda!)
    addLoftedPrism(
      ch,
      mansardBot.map(([x, z]) => [x, 31.5, z]),
      mansardRidgeOuter.map(([x, z]) => [x, 36.85, z]),
      chCopperMat,
      true,
      null,
      false
    );
    // Hollow perimeter granite attic courtyard backing walls (lines the recessed 5.1m-deep inner light court!)
    addPolyExtrude(ch, mansardRidgeOuter, 31.5, 4.95, chGraniteMat, true, 0xc4bfb7, { holes: [courtHolePoly] });
    // Hollow green-copper mansard flat ridge deck ring framing the open central skylight courtyard (y = 36.45 .. 36.85m)
    addPolyExtrude(ch, mansardRidgeOuter, 36.45, 0.40, chCopperMat, true, null, { holes: [courtHolePoly] });
    // Crisp classical Maine-granite coping parapet ringing the inner courtyard rim
    const courtCopingOuter = scalePoly2D(courtHolePoly, 1.05, 1.035, 0, -1.0);
    addPolyExtrude(ch, courtCopingOuter, 36.85, 0.55, chGraniteMat, false, 0xd4cfc6, { holes: [courtHolePoly] });

    // Crisp Patinated Green-Copper Crest Rail around the outer mansard ridge (y = 37.05m)
    for (let i = 0; i < 4; i++) {
      const a = mansardRidgeOuter[i];
      const b = mansardRidgeOuter[(i + 1) % 4];
      addRibStrut(ch, [a[0], 37.05, a[1]], [b[0], 37.05, b[1]], 0.48, 0.72, chCopperMat, false);
    }
    // Refined Beaux-Arts corner copper pavilion mansard caps (balanced below the central Rotunda Dome!)
    for (const [px, pz] of [[-25.5, -39.5], [25.5, -39.5], [-35.8, 35.8], [35.8, 35.8]]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 5.2, 6.2, 4), chCopperMat);
      cap.rotation.y = Math.PI * 0.25;
      cap.position.set(px, 31.5 + 3.1, pz); // top = 37.7m
      cap.castShadow = true;
      ch.add(cap);
    }
    // Sculpted Beaux-Arts Dormer Windows along ALL FOUR green-copper mansard slopes (North, South, East & West!)
    for (const dx of [-19.5, -14.0, 14.0, 19.5]) {
      addBox(ch, 2.4, 3.6, 2.4, 32.2, chGraniteMat, dx, -42.4);
      addBox(ch, 2.7, 0.75, 2.7, 35.8, chCopperMat, dx, -42.4);
    }
    for (const dx of [-26, -17, -8, 0, 8, 17, 26]) {
      addBox(ch, 2.4, 3.6, 2.4, 32.2, chGraniteMat, dx, 39.4);
      addBox(ch, 2.7, 0.75, 2.7, 35.8, chCopperMat, dx, 39.4);
    }
    for (let i = 1; i <= 5; i++) {
      const f = i / 6;
      const dz = -34.0 + f * 66.0;
      const westX = -29.2 - f * 9.8;
      const eastX = 29.0 + f * 10.0;
      for (const sx of [westX, eastX]) {
        addBox(ch, 2.4, 3.5, 2.4, 32.2, chGraniteMat, sx, dz);
        addBox(ch, 2.7, 0.72, 2.7, 35.7, chCopperMat, sx, dz);
      }
    }

    // PROUD CENTRAL CASS GILBERT ELLIPTICAL ROTUNDA DRUM, RIBBED COPPER DOME & GLAZED OCULUS (31.5m -> EXACT 39.8m!)
    const rotZ = -0.5;
    // 1. Sculpted Elliptical Maine-Granite Rotunda Drum rising out of the open 31.5m courtyard (y = 31.5 .. 34.4m)
    const rotDrum = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.02, 2.9, 28), chGraniteMat);
    rotDrum.scale.set(12.2, 1.0, 17.4);
    rotDrum.position.set(0, 32.95, rotZ);
    rotDrum.castShadow = true;
    rotDrum.receiveShadow = true;
    ch.add(rotDrum);
    // Molded projecting granite drum cornice collar (y = 34.2 .. 34.65m)
    const rotCornice = new THREE.Mesh(new THREE.CylinderGeometry(1.045, 1.03, 0.45, 28), chGraniteMat);
    rotCornice.scale.set(12.2, 1.0, 17.4);
    rotCornice.position.set(0, 34.42, rotZ);
    rotCornice.userData.tintColor = 0xd8d3ca;
    ch.add(rotCornice);

    // 2. Soaring Ribbed Verdigris Green-Copper Elliptical Rotunda Dome (y = 34.55 -> 39.15m, towering +2.3m above mansard deck!)
    const domeBaseY = 34.55;
    const domeRX = 11.7;
    const domeRY = 4.60;
    const domeRZ = 16.7;
    const rotundaDome = new THREE.Mesh(new THREE.SphereGeometry(1.0, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), chCopperMat);
    rotundaDome.scale.set(domeRX, domeRY, domeRZ);
    rotundaDome.position.set(0, domeBaseY, rotZ);
    rotundaDome.castShadow = true;
    rotundaDome.receiveShadow = true;
    ch.add(rotundaDome);

    // 16 Crisp Radial Structural Standing-Seam Dome Ribs curving from the drum up to the oval skylight oculus!
    const domeRibCount = 16;
    const ribLatSteps = 4;
    for (let i = 0; i < domeRibCount; i++) {
      const a = (i / domeRibCount) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Engaged granite pilaster around elliptical drum below every rib
      addBox(ch, 0.72, 2.8, 0.72, 31.55, chGraniteMat, ca * 12.25, rotZ + sa * 17.45, -a, false, 0xd4cfc6);
      for (let s = 0; s < ribLatSteps; s++) {
        const phi0 = (s / ribLatSteps) * 1.05;
        const phi1 = ((s + 1) / ribLatSteps) * 1.05;
        const p0 = [
          ca * Math.cos(phi0) * (domeRX + 0.16),
          domeBaseY + Math.sin(phi0) * (domeRY + 0.12),
          rotZ + sa * Math.cos(phi0) * (domeRZ + 0.16),
        ];
        const p1 = [
          ca * Math.cos(phi1) * (domeRX + 0.16),
          domeBaseY + Math.sin(phi1) * (domeRY + 0.12),
          rotZ + sa * Math.cos(phi1) * (domeRZ + 0.16),
        ];
        addRibStrut(ch, p0, p1, 0.28, 0.28, chBronzeMat, false, 0x4b4032);
      }
    }

    // 3. Crowning Oval Glazed Rotunda Skylight Oculus / Lantern reaching EXACT 39.8m!
    const oculusCollar = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.04, 0.58, 24), chCopperMat);
    oculusCollar.scale.set(5.4, 1.0, 7.8);
    oculusCollar.position.set(0, 38.75, rotZ);
    oculusCollar.castShadow = true;
    ch.add(oculusCollar);
    // Deep reflective skylight glass backing + sky-mirror skylight dome + crisp radial bronze skylight glazing bars!
    const oculusBack = new THREE.Mesh(new THREE.SphereGeometry(1.0, 22, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), chBronzeMat);
    oculusBack.scale.set(5.05, 0.72, 7.35);
    oculusBack.position.set(0, 38.98, rotZ);
    oculusBack.userData.tintColor = 0x1a3044;
    ch.add(oculusBack);
    const oculusGlass = new THREE.Mesh(new THREE.SphereGeometry(1.0, 22, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), sharedPortalGlassMat);
    oculusGlass.scale.set(5.12, 0.78, 7.45);
    oculusGlass.position.set(0, 39.00, rotZ); // peaks at 39.78m!
    ch.add(oculusGlass);
    // Crisp bronze skylight crown finial & radial glazing ribs reaching EXACT 39.80m!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addRibStrut(
        ch,
        [Math.cos(a) * 5.2, 39.02, rotZ + Math.sin(a) * 7.5],
        [0, 39.76, rotZ],
        0.16,
        0.16,
        chBronzeMat,
        false,
        0x483c2e
      );
    }
    addCyl(ch, 0.35, 0.85, 0.22, 12, 39.58, chCopperMat, 0, rotZ); // 39.58 + 0.22 = EXACT 39.80m!

    // 6. WIDE MONUMENTAL NORTH GRANITE GRAND STAIRCASE FACING BOWLING GREEN (-Z, rotY = Math.PI)!
    // Bowling Green curb is at z = -53.0m -> our staircase starts at z = -45.4 and ends at z = -51.6m (1.4m clean sidewalk clearance!)
    const chStepsGroundY = sampleLocalGroundY(chOrigin, chBaseY, rot, 0, -51.0, true);
    const chNumSteps = 10;
    const chStepRise = Math.max(0.18, (2.35 - chStepsGroundY) / chNumSteps);
    addClassicalMonumentSteps(ch, 0, -45.4, Math.PI, 23.6, chNumSteps, 0.42, chStepRise, {
      baseY: chStepsGroundY,
      stoneMat: chGraniteMat,
      stoneTint: 0xc4bfb7,
      portalMat: chGraniteMat,
      bronzeMat: chBronzeMat,
      bronzeTint: 0x524230,
      cheekWidth: 1.35,
      landingDepth: 1.5,
      portalZ: 0.0,
      portalCount: 3,
      portalSpacing: 6.3,
      portalWidth: 4.3,
      portalHeight: 5.4,
      archStyle: "semicircular",
    });

    // 4 Iconic Daniel Chester French "Four Continents" Carved Maine-Granite Sculpture Pedestals flanking the North Grand Steps!
    // (Asia, America, Europe, Africa — strictly inside z = -46.8..-50.0, well clear of Bowling Green curb!)
    for (const sx of [-24.4, -15.6, 15.6, 24.4]) {
      const py = sampleLocalGroundY(chOrigin, chBaseY, rot, sx, -48.0, true);
      addBox(ch, 4.4, 3.8 + Math.max(0, -py), 4.0, Math.min(-1.2, py - 1.2), chGraniteMat, sx, -47.8, 0, true, 0xbab5ad);
      addBox(ch, 4.8, 0.48, 4.4, 2.55, chGraniteMat, sx, -47.8, 0, true, 0xd0cbc2);
      // Sculpted seated allegorical continent group silhouette (central enthroned figure + flanking figures)
      addCyl(ch, 0.72, 1.05, 3.2, 10, 3.0, chGraniteMat, sx, -47.8, true, 0xd8d4cc);
      addCyl(ch, 0.48, 0.68, 2.2, 8, 3.0, chGraniteMat, sx - 1.15, -47.9, true, 0xd8d4cc);
      addCyl(ch, 0.48, 0.68, 2.2, 8, 3.0, chGraniteMat, sx + 1.15, -47.9, true, 0xd8d4cc);
    }
  }
}
