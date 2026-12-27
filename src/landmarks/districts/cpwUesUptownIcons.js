import * as THREE from "three";

// ============================================================================
// DISTRICT 10 — UPPER EAST SIDE, CENTRAL PARK WEST, LINCOLN CENTER & UPTOWN
// Pure-Code 1:1 World-Famous Architectural Landmarks (6 Iconic Complexes,
// 14 Verified DoITT BINs + Revson Fountain Plaza, <= 4 DC per landmark group!)
//
// Landmarks built:
//   1. Solomon R. Guggenheim Museum (1071 Fifth Ave, BIN 1046946)
//   2. The San Remo (145 Central Park West, BIN 1028714)
//   3. The Dakota (1 W 72nd St, BIN 1028637) & The Beresford (211 CPW, BIN 1031141)
//   4. The Eldorado (300 CPW, BIN 1031607) & American Museum of Natural History
//      (200 CPW, BIN 1083846) + Rose Center for Earth and Space (BIN 1090575)
//   5. Lincoln Center for the Performing Arts (Met Opera BIN 1081022,
//      David Geffen Hall BIN 1081023, David H. Koch Theater BIN 1028831,
//      & Josie Robertson Plaza + Revson Fountain)
//   6. Cathedral of St. John the Divine (1047 Amsterdam Ave, BINs 1082706,
//      1089329, 1089652) & Columbia University Low Memorial Library
//      (535 W 116th St, BIN 1084472)
// ============================================================================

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
 * Procedural 512x512 High-Gothic Stained-Glass Atlas for Cathedral of St. John the Divine:
 *  - Left half (u in [0, 0.5]): 16-petal Great West Front Rose Window (12.2m diameter)
 *  - Right half (u in [0.5, 1.0]): Tall Gothic clerestory & apse lancets
 */
function makeCathedralStainedGlassTexture() {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return makeHeadlessFallbackTex([140, 120, 200, 255]);
  }
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return makeHeadlessFallbackTex([140, 120, 200, 255]);

  ctx.fillStyle = "#141824";
  ctx.fillRect(0, 0, 512, 512);

  // --- LEFT HALF: 16-Petal Great West Front Rose Window ---
  const cx = 128;
  const cy = 256;
  const R = 118;

  const radGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, R);
  radGrad.addColorStop(0.0, "#ffe488");
  radGrad.addColorStop(0.24, "#f48832");
  radGrad.addColorStop(0.52, "#bf2246");
  radGrad.addColorStop(0.78, "#1e4ec4");
  radGrad.addColorStop(1.0, "#102152");
  ctx.fillStyle = radGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  const petals = 16;
  const palette = ["#265ce0", "#cf2648", "#ffbf38", "#1d9480", "#6a2eb8", "#eb7228"];
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 1) / petals) * Math.PI * 2;
    const aMid = (a0 + a1) * 0.5;

    ctx.fillStyle = palette[i % palette.length];
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * 34, cy + Math.sin(a0) * 34);
    ctx.arc(cx, cy, R - 10, a0 + 0.03, a1 - 0.03);
    ctx.lineTo(cx + Math.cos(a1) * 34, cy + Math.sin(a1) * 34);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = i % 2 === 0 ? "#ffd868" : "#5cc4ff";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(aMid) * 88, cy + Math.sin(aMid) * 88, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#161b26";
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.strokeStyle = "#151a24";
    ctx.lineWidth = 4.0;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    ctx.stroke();
  }
  for (const [rad, lw] of [
    [R, 8],
    [R * 0.74, 4.5],
    [R * 0.44, 4.2],
    [22, 4.0],
  ]) {
    ctx.strokeStyle = "#141822";
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#ffe896";
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.fill();

  // --- RIGHT HALF: Tall Gothic Lancet Windows ---
  const lx0 = 264;
  const lw = 114;
  for (let k = 0; k < 2; k++) {
    const x = lx0 + k * 124;
    const g = ctx.createLinearGradient(x, 20, x, 496);
    g.addColorStop(0.0, "#ffd258");
    g.addColorStop(0.24, "#c62448");
    g.addColorStop(0.56, "#2254c8");
    g.addColorStop(0.84, "#1e8880");
    g.addColorStop(1.0, "#294696");
    ctx.fillStyle = g;
    ctx.fillRect(x + 8, 22, lw - 16, 468);

    for (let row = 0; row < 6; row++) {
      const my = 72 + row * 72;
      ctx.fillStyle = row % 2 === 0 ? "#ffd868" : "#ff824e";
      ctx.beginPath();
      ctx.moveTo(x + lw * 0.5, my - 19);
      ctx.lineTo(x + lw * 0.5 + 20, my);
      ctx.lineTo(x + lw * 0.5, my + 19);
      ctx.lineTo(x + lw * 0.5 - 20, my);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#161c26";
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    ctx.strokeStyle = "#151a22";
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 8, 22, lw - 16, 468);
    ctx.beginPath();
    ctx.moveTo(x + lw * 0.5, 22);
    ctx.lineTo(x + lw * 0.5, 490);
    ctx.stroke();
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

/** Pitched gable roof extruded along X (ridge parallel to X, cross-section in Z/Y) */
function makePitchedRoofAlongX(lenX, widthZ, ridgeH) {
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

/** Pitched gable roof extruded along Z (ridge parallel to Z, cross-section in X/Y) */
function makePitchedRoofAlongZ(widthX, lenZ, ridgeH) {
  const s = new THREE.Shape();
  s.moveTo(-widthX * 0.5, 0);
  s.lineTo(widthX * 0.5, 0);
  s.lineTo(0, ridgeH);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: lenZ, bevelEnabled: false });
  g.translate(0, 0, -lenZ * 0.5);
  return g;
}

/** Circular Rose Window disc mapped 1:1 onto left half of stained-glass atlas (cx=128, cy=256, R=118/512=0.23) */
function makeRoseDiscGeo(radius, thickness = 0.55) {
  const g = new THREE.CylinderGeometry(radius, radius, thickness, 32, 1, false);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    uv.setXY(i, 0.25 + (px / radius) * 0.225, 0.5 + (pz / radius) * 0.225);
  }
  uv.needsUpdate = true;
  return g;
}

/** Stained-glass lancet box mapped onto right half of stained-glass atlas */
function makeLancetBoxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, 0.54 + uv.getX(i) * 0.42, 0.04 + uv.getY(i) * 0.92);
  }
  uv.needsUpdate = true;
  return g;
}

/**
 * Watertight tapered helical / sloped concrete spiral band for the Guggenheim Museum:
 * Builds outer flared curved wall + solid top parapet rim + solid bottom overhang soffit
 * (CCW outward winding, zero hollow undersides, optional gentle helical vertical rise!).
 */
function makeGuggenheimSpiralBandGeo({
  rBotOuter,
  rTopOuter,
  rInner,
  yBot,
  yTop,
  helicalTiltY = 0.0,
  tiltAngleOffset = 0.0,
  segs = 44,
}) {
  const pos = [];
  const pushQuad = (a, b, c, d) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  };

  // Ring points CCW looking from +Y: (cos(th), y, -sin(th))
  const bo = [];
  const to = [];
  const bi = [];
  const ti = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const th = u * Math.PI * 2;
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    // Subtle continuous canted slope around the circle evocative of Wright's rising spiral ramp!
    const dy = Math.sin(th + tiltAngleOffset) * helicalTiltY;
    bo.push([cs * rBotOuter, yBot + dy, -sn * rBotOuter]);
    to.push([cs * rTopOuter, yTop + dy, -sn * rTopOuter]);
    bi.push([cs * rInner, yBot + dy, -sn * rInner]);
    ti.push([cs * rInner, yTop + dy, -sn * rInner]);
  }

  for (let i = 0; i < segs; i++) {
    // Outer canted concrete parapet wall (outward normal)
    pushQuad(bo[i], bo[i + 1], to[i + 1], to[i]);
    // Top horizontal parapet cap ledge (+Y normal)
    pushQuad(to[i], to[i + 1], ti[i + 1], ti[i]);
    // Bottom overhang soffit (-Y normal, visible when standing on Fifth Ave looking up!)
    pushQuad(bi[i], bi[i + 1], bo[i + 1], bo[i]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Watertight 4-sided hipped/mansard roof frustum (rectangular base -> inset ridge or flat deck)
 */
function makeMansardRoofGeo(wBot, dBot, wTop, dTop, h) {
  const hwB = wBot * 0.5;
  const hdB = dBot * 0.5;
  const hwT = wTop * 0.5;
  const hdT = dTop * 0.5;
  // CCW looking from +Y: SW(-x,+z), SE(+x,+z), NE(+x,-z), NW(-x,-z)
  const B = [
    [-hwB, 0, hdB],
    [hwB, 0, hdB],
    [hwB, 0, -hdB],
    [-hwB, 0, -hdB],
  ];
  const T = [
    [-hwT, h, hdT],
    [hwT, h, hdT],
    [hwT, h, -hdT],
    [-hwT, h, -hdT],
  ];
  const pos = [];
  const pushTri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    pushTri(B[i], B[j], T[j]);
    pushTri(B[i], T[j], T[i]);
  }
  if (wTop > 0.05 && dTop > 0.05) {
    pushTri(T[0], T[1], T[2]);
    pushTri(T[0], T[2], T[3]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Build all 6 World-Famous District 10 Landmarks (Upper East Side, Central Park West,
 * Lincoln Center & Uptown Morningside Heights).
 * Plugs seamlessly into `buildHeroLandmarks(sampleTerrain, [buildCpwUesUptownIcons])`.
 */
export function buildCpwUesUptownIcons(ctx) {
  const {
    nightEmissives,
    textures,
    sharedPortalStoneMat,
    sharedWarmLobbyMat,
    sharedPortalGlassMat,
    sampleSidewalk,
    sampleLocalGroundY,
    latLonToLocal,
    placeAt,
    addBox,
    addTintedBox,
    addCyl,
    addPolyExtrude,
    addParapetRim,
    addRibStrut,
    makeSemicircularArchGeo,
    makePointedArchGeo,
    addFoundationApron,
    addFoundationCylApron,
    addFoundationShapeApron,
    addGrandRevolvingPortal,
    addClassicalMonumentSteps,
    addCurvedGlassWall,
    makeFacadeTexture,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
  } = ctx;

  // Helper: find lowest local ground elevation across a footprint AABB so sloped hills
  // (Morningside Park, Central Park West, Fifth Ave) NEVER leave a floating corner!
  function minFootprintGroundY(origin, baseY, rotY, minX, maxX, minZ, maxZ) {
    let minY = 0;
    const xs = [minX, (minX + maxX) * 0.5, maxX];
    const zs = [minZ, (minZ + maxZ) * 0.5, maxZ];
    for (const lx of xs) {
      for (const lz of zs) {
        const gy = sampleLocalGroundY(origin, baseY, rotY, lx, lz, true);
        if (gy < minY) minY = gy;
      }
    }
    return minY;
  }

  // Helper: convert world (lat, lon) into local (lx, lz) coordinates of a parent placed at (origin, rotY)
  function worldToLocalInFrame(origin, rotY, lat, lon) {
    const p = latLonToLocal(lat, lon);
    const dx = p.x - origin.x;
    const dz = p.z - origin.z;
    const cosP = Math.cos(rotY);
    const sinP = Math.sin(rotY);
    return {
      x: dx * cosP - dz * sinP,
      z: dx * sinP + dz * cosP,
      wx: p.x,
      wz: p.z,
    };
  }

  // =========================================================================
  // 1. SOLOMON R. GUGGENHEIM MUSEUM (1071 Fifth Ave — BIN 1046946, 41.6m)
  //    Frank Lloyd Wright's inverted expanding creamy-white spiral rotunda,
  //    dark recessed ribbon skylights, faceted glass oculus skylight,
  //    smaller Monitor rotunda & clean rectangular limestone Annex behind!
  //    Draw Calls: 3 DC (+ global 0-DC lobby glass/glow)
  // =========================================================================
  {
    const rot = -0.5044;
    const origin = latLonToLocal(40.783004, -73.958892);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const gug = placeAt(40.783004, -73.958892, rot, baseY);
    gug.name = "Solomon_R_Guggenheim_Museum";
    gug.userData = { heroBin: 1046946, heroName: "Solomon R. Guggenheim Museum" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -19.2, 19.0, -31.0, 29.0);
    const skirtBot = Math.min(-2.4, minGround - 2.4);
    const fifthEntryY = sampleLocalGroundY(origin, baseY, rot, -16.2, -3.5, true);

    // 3 Museum-Grade Guggenheim Materials -> 3 DC total!
    const gugConcreteMat = createWeatheredStoneMaterial({
      color: 0xf4efe4, // Iconic Wright warm creamy-white painted concrete
      roughness: 0.72,
      metalness: 0.03,
      weathering: 0.34,
      blockW: 3.4,
      blockH: 1.6,
      vertexColors: true,
      seed: 101.1,
    });
    const gugGlassMat = createImperfectGlassMaterial({
      color: 0x2b3e50,
      emissive: 0xffe2a6,
      roughness: 0.07,
      metalness: 0.62,
      envMapIntensity: 1.75,
      paneW: 1.8,
      paneH: 2.2,
      rollerWave: 0.82,
      iridescence: 0.32,
      nightEmissives,
      dayBase: 0.06,
      baseIntensity: 1.65,
      seed: 101.2,
    });
    const gugBronzeMat = createPatinaMetalMaterial({
      color: 0x3b352e,
      roughness: 0.30,
      metalness: 0.76,
      patina: 0.08,
      patinaColor: 0x526b62,
      envMapIntensity: 1.25,
      vertexColors: true,
      seed: 101.3,
    });

    // Main Inverted Expanding Spiral Rotunda center strictly inside verified DoITT arc
    // (X: -19.6..+19.5, Z: -31.5..+29.7 -> center (-1.7, +11.6), max R = 16.6m -> X[-18.3..+14.9], Z[-5.0..+28.2])
    const rCx = -1.7;
    const rCz = 11.6;

    // 1. Grounded Fifth Ave Concrete Podium Plinth & Circular Foundation Apron
    addCyl(gug, 12.2, 12.5, 4.1 - skirtBot, 40, skirtBot, gugConcreteMat, rCx, rCz, true, 0xeae3d4);
    addFoundationCylApron(gug, 12.6, 12.6, 36, rCx, rCz, skirtBot, 0.05);
    // Low circular ground-level concrete terrace ring skirting the Fifth Ave base
    addCyl(gug, 13.8, 14.0, 2.2 - skirtBot, 40, skirtBot, gugConcreteMat, rCx, rCz, true, 0xe4dccb);

    // 2. FIVE ASCENDING, PROGRESSIVELY WIDENING CREAMY-WHITE SPIRALING CONCRETE BANDS!
    //    Separated by continuous deep recessed dark-glass ribbon skylight strips!
    const bands = [
      { yBot: 3.6, yTop: 7.4, rBot: 12.0, rTop: 12.8, tilt: 0.22 },
      { yBot: 8.1, yTop: 12.0, rBot: 12.9, rTop: 13.7, tilt: 0.25 },
      { yBot: 12.7, yTop: 16.7, rBot: 13.8, rTop: 14.65, tilt: 0.28 },
      { yBot: 17.4, yTop: 21.5, rBot: 14.75, rTop: 15.65, tilt: 0.30 },
      { yBot: 22.2, yTop: 27.2, rBot: 15.75, rTop: 16.6, tilt: 0.16 }, // Wide iconic top crown gallery ring!
    ];
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      const bandMesh = new THREE.Mesh(
        makeGuggenheimSpiralBandGeo({
          rBotOuter: b.rBot,
          rTopOuter: b.rTop,
          rInner: b.rBot - 2.1,
          yBot: b.yBot,
          yTop: b.yTop,
          helicalTiltY: b.tilt,
          tiltAngleOffset: i * 0.45,
          segs: 44,
        }),
        gugConcreteMat
      );
      bandMesh.position.set(rCx, 0, rCz);
      bandMesh.castShadow = true;
      bandMesh.receiveShadow = true;
      gug.add(bandMesh);

      // Continuous dark recessed ribbon skylight glass drum tucked cleanly inside each spiral gap!
      if (i < bands.length - 1) {
        const slitBot = b.yTop - 0.55;
        const slitTop = bands[i + 1].yBot + 0.55;
        const slitR = b.rTop - 1.15;
        addCurvedGlassWall(gug, {
          yBot: slitBot,
          yTop: slitTop,
          heightSegs: 2,
          radialSegs: 36,
          cx: rCx,
          cz: rCz,
          rX: slitR,
          rZ: slitR,
          mat: gugGlassMat,
          castShadow: false,
        });
        // 12 radial structural web mullions inside the dark ribbon skylight slit
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const m = addBox(
            gug,
            0.22,
            slitTop - slitBot,
            0.48,
            slitBot,
            gugBronzeMat,
            rCx + Math.cos(a) * (slitR + 0.12),
            rCz - Math.sin(a) * (slitR + 0.12),
            a,
            false
          );
          m.rotation.y = a;
        }
      }
    }

    // Top inner concrete parapet ring & recessed central skylight drum
    addCyl(gug, 14.8, 15.2, 1.35, 40, 26.8, gugConcreteMat, rCx, rCz, true, 0xeee8db);
    addCyl(gug, 13.0, 13.0, 0.85, 36, 26.4, gugConcreteMat, rCx, rCz, false, 0xd8d0c0);

    // 3. ICONIC FACETED DOMED GLASS OCULUS SKYLIGHT (12-segment dome + spider-web ribs!)
    const oculusR = 13.6;
    const oculusDome = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, oculusR, 3.6, 12, 2, false),
      gugGlassMat
    );
    oculusDome.position.set(rCx, 27.6 + 1.8, rCz);
    oculusDome.castShadow = false;
    gug.add(oculusDome);
    // Central bright oculus lantern cap
    addCyl(gug, 3.35, 3.55, 0.55, 12, 31.1, gugGlassMat, rCx, rCz, false);
    // 12 sculptural radiating oculus skylight spider ribs converging to the crown ring!
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      addRibStrut(
        gug,
        [rCx + Math.cos(a) * oculusR, 27.55, rCz - Math.sin(a) * oculusR],
        [rCx + Math.cos(a) * 3.1, 31.35, rCz - Math.sin(a) * 3.1],
        0.34,
        0.42,
        gugConcreteMat,
        true,
        0xf0eadc
      );
    }
    // Concentric bronze skylight purlin ring halfway up the faceted oculus
    const purlin = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.16, 6, 12), gugBronzeMat);
    purlin.rotation.x = Math.PI * 0.5;
    purlin.position.set(rCx, 29.45, rCz);
    gug.add(purlin);

    // 4. SMALLER WHITE MONITOR ROTUNDA (North Fifth Ave side: cx = -6.6, cz = -16.8, r = 8.4m)
    const mCx = -6.6;
    const mCz = -16.8;
    addFoundationCylApron(gug, 8.6, 8.6, 28, mCx, mCz, skirtBot, 0.05);
    addCyl(gug, 7.7, 7.9, 6.2 - skirtBot, 32, skirtBot, gugConcreteMat, mCx, mCz, true, 0xf0eae0);
    // Recessed ribbon glazing band wrapping Monitor rotunda
    addCurvedGlassWall(gug, {
      yBot: 5.8,
      yTop: 8.4,
      heightSegs: 2,
      radialSegs: 28,
      cx: mCx,
      cz: mCz,
      rX: 7.45,
      rZ: 7.45,
      mat: gugGlassMat,
      castShadow: false,
    });
    // Flared upper creamy-white Monitor cylinder drum
    const monTop = new THREE.Mesh(
      makeGuggenheimSpiralBandGeo({
        rBotOuter: 8.0,
        rTopOuter: 8.55,
        rInner: 6.4,
        yBot: 8.2,
        yTop: 15.8,
        helicalTiltY: 0.0,
        segs: 32,
      }),
      gugConcreteMat
    );
    monTop.position.set(mCx, 0, mCz);
    monTop.castShadow = true;
    gug.add(monTop);
    addCyl(gug, 6.6, 6.6, 0.6, 28, 15.3, gugConcreteMat, mCx, mCz, false, 0xd8d2c6);

    // Signature Frank Lloyd Wright horizontal floating concrete gallery bar bridging BOTH rotundas!
    addBox(gug, 14.5, 4.2, 16.5, 5.2, gugConcreteMat, -7.8, -3.5, 0, true);
    addBox(gug, 13.4, 2.2, 15.2, 3.0, gugGlassMat, -7.8, -3.5, 0, false); // Recessed clerestory strip beneath bridge

    // 5. GWATHMEY SIEGEL RECTANGULAR LIMESTONE ANNEX TOWER (Behind on East/NE side -> EXACT 41.6m!)
    //    Strictly inside DoITT rectangle & 0.65m clear of East neighbor BIN 1046964 (minX = 14.73)
    addBox(gug, 12.8, 41.6 - skirtBot, 29.0, skirtBot, gugConcreteMat, 7.65, -16.2, 0, true, 0xe0d7c7);
    addFoundationApron(gug, 12.6, 28.8, 7.65, -16.2, skirtBot, 0.05);
    addParapetRim(gug, 12.9, 29.2, 40.4, 1.2, 0.65, gugConcreteMat, 7.65, -16.2, 0xd6ccb9);
    // Crisp architectural grid of recessed modern gallery windows on West & East Annex facades
    for (const wy of [12.0, 19.0, 26.0, 33.0]) {
      for (const wz of [-26.2, -19.6, -13.0, -6.4]) {
        addBox(gug, 0.35, 3.6, 4.2, wy, gugGlassMat, 1.18, wz, 0, false);
        addBox(gug, 0.35, 3.6, 4.2, wy, gugGlassMat, 14.12, wz, 0, false);
        addBox(gug, 0.42, 0.24, 4.4, wy + 1.7, gugBronzeMat, 1.18, wz, 0, false);
        addBox(gug, 0.42, 0.24, 4.4, wy + 1.7, gugBronzeMat, 14.12, wz, 0, false);
      }
      // Subtle limestone horizontal score course across North (89th St) face
      addBox(gug, 12.8, 0.28, 0.32, wy - 0.5, gugBronzeMat, 7.65, -30.72, 0, false, 0x9c9488);
    }

    // Low East 88th St podium wing fitting the verified DoITT East bump (X: +12..+19.0, Z: -0.5..+17.6, clear of BIN 1046964 Z <= -6.96)
    addBox(gug, 7.6, 11.4 - skirtBot, 17.6, skirtBot, gugConcreteMat, 15.0, 8.6, 0, true, 0xe4dccd);
    addFoundationApron(gug, 7.4, 17.4, 15.0, 8.6, skirtBot, 0.05);
    addBox(gug, 0.3, 3.0, 13.0, 5.2, gugGlassMat, 18.85, 8.6, 0, false);

    // 6. FIFTH AVENUE RECESSED GLASS ENTRANCE (facing West -X onto Fifth Ave, slope-grounded!)
    const entryGroup = new THREE.Group();
    entryGroup.position.set(-15.0, fifthEntryY, -3.5);
    entryGroup.rotation.y = -Math.PI * 0.5;
    gug.add(entryGroup);
    // Flush dark stone threshold & concrete eyebrow canopy
    addTintedBox(entryGroup, 11.0, 0.65, 3.6, -0.55, sharedPortalStoneMat, 0, 1.4, 0x383d44, false);
    addBox(entryGroup, 11.2, 0.48, 3.8, 3.45, gugConcreteMat, 0, 1.65, 0, true);
    // Warm recessed museum foyer behind clean dark-bronze framed glass doors
    addTintedBox(entryGroup, 9.6, 3.35, 0.16, 0.05, sharedWarmLobbyMat, 0, -0.35, null, false);
    addTintedBox(entryGroup, 9.4, 3.3, 0.06, 0.05, sharedPortalGlassMat, 0, 0.45, null, false);
    for (const mx of [-4.6, -2.3, 0, 2.3, 4.6]) {
      addBox(entryGroup, 0.14, 3.45, 0.24, 0.02, gugBronzeMat, mx, 0.48, 0, false);
    }
    addBox(entryGroup, 9.8, 0.18, 0.28, 3.32, gugBronzeMat, 0, 0.48, 0, false);
  }

  // =========================================================================
  // 2. THE SAN REMO (145 Central Park West — BIN 1028714, 122.0m)
  //    Emery Roth's iconic buff-limestone & tan-brick U-shaped CPW palace
  //    rising symmetrically into twin 10-story Corinthian-columned Classical
  //    Temple towers with cylindrical cupolas & glowing bronze lanterns!
  //    Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.505295;
    const origin = latLonToLocal(40.778008, -73.975134);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const sr = placeAt(40.778008, -73.975134, rot, baseY);
    sr.name = "The_San_Remo";
    sr.userData = { heroBin: 1028714, heroName: "The San Remo" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -24.5, 20.2, -31.0, 30.0);
    const skirtBot = Math.min(-2.4, minGround - 2.4);
    const cpwEntryY = sampleLocalGroundY(origin, baseY, rot, 20.4, 0.0, true);

    // 3 Museum-Grade Emery Roth CPW Materials -> 3 DC total!
    const srTrimMat = createWeatheredStoneMaterial({
      color: 0xede4d3,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.56,
      vertexColors: true,
      seed: 102.1,
    });
    const srFacadeTex = makeFacadeTexture({
      bg: "#d8c4a4",
      win: "#28394a",
      winDeep: "#182430",
      mullion: "#cbb798",
      sill: "#eee5d4",
      cols: 8,
      rows: 14,
      winW: 0.48,
      winH: 0.60,
      verticalRibs: true,
      ribWidth: 0.14,
      seedOffset: 102,
    });
    const srFacadeEm = makeFacadeTexture({
      lit: "#ffe2a0",
      cols: 8,
      rows: 14,
      winW: 0.48,
      winH: 0.60,
      isEmissive: true,
      seedOffset: 102,
    });
    const srFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: srFacadeTex,
      emissive: 0xffe09c,
      emissiveMap: srFacadeEm,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.58,
      metricTile: [18, 42],
      roofMat: srTrimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 102.2,
    });
    const srBronzeMat = createPatinaMetalMaterial({
      color: 0x5c4c38,
      roughness: 0.30,
      metalness: 0.78,
      patina: 0.24,
      patinaColor: 0x4f8a78,
      envMapIntensity: 1.25,
      vertexColors: true,
      seed: 102.3,
    });

    // Exact verified U-shaped DoITT footprint:
    //   CPW East Spine: X[+3.7..+20.3], Z[-30.2..+30.0] (w=16.6, d=60.2, cx=12.0, cz=-0.1)
    //   North 75th St Wing: X[-21.4..+20.3], Z[-31.2..-14.4] (w=41.7, d=16.8, cx=-0.55, cz=-22.8)
    //   South 74th St Wing: X[-24.6..+20.3], Z[+13.3..+30.0] (w=44.9, d=16.7, cx=-2.15, cz=+21.65)
    //   West return nibs framing courtyard: X[-18.2..-5.8, Z:-14.4..-5.6] & X[-21.0..-5.0, Z:+4.2..+13.3]
    const uWings = [
      [16.6, 60.2, 12.0, -0.1],
      [41.7, 16.8, -0.55, -22.8],
      [44.9, 16.7, -2.15, 21.65],
      [12.4, 8.8, -12.0, -10.0],
      [15.8, 9.0, -13.0, 8.8],
    ];

    // 1. 3-Story Rusticated Buff-Limestone Base Plinth (skirtBot -> 13.5m)
    for (const [w, d, cx, cz] of uWings) {
      addBox(sr, w, 13.5 - skirtBot, d, skirtBot, srTrimMat, cx, cz, 0, true, 0xe8decb);
      addFoundationApron(sr, w, d, cx, cz, skirtBot, 0.05);
    }
    // Molded projecting limestone cornice belt along CPW & 74th/75th St at 13.2m
    addBox(sr, 17.4, 1.15, 61.0, 12.6, srTrimMat, 12.0, -0.1);
    addBox(sr, 42.4, 1.15, 17.5, 12.6, srTrimMat, -0.55, -22.8);
    addBox(sr, 45.6, 1.15, 17.4, 12.6, srTrimMat, -2.15, 21.65);

    // 2. 17-Story Tan-Brick & Limestone U-Shaped Main Palazzo Shaft (13.5m -> 58.0m)
    for (const [w, d, cx, cz] of uWings) {
      addBox(sr, w - 0.4, 44.5, d - 0.4, 13.5, srFacadeMat, cx, cz);
    }
    // Classical limestone pilasters & belt stringcourses articulating the Central Park West facade!
    for (const pz of [-29.8, -21.0, -12.0, -4.0, 4.0, 12.0, 21.0, 29.8]) {
      addBox(sr, 0.85, 45.5, 1.4, 13.5, srTrimMat, 20.1, pz, 0, false, 0xe6dcc8);
    }
    for (const by of [28.0, 44.0, 57.5]) {
      addBox(sr, 17.2, 0.9, 60.8, by, srTrimMat, 12.0, -0.1);
    }
    addParapetRim(sr, 16.8, 60.4, 58.0, 1.6, 0.9, srTrimMat, 12.0, -0.1);

    // Setback Terrace Shoulders rising from 58m -> 67m on North & South wings
    for (const tz of [-22.4, 21.4]) {
      addBox(sr, 26.0, 9.0, 15.6, 58.0, srFacadeMat, 6.2, tz);
      addParapetRim(sr, 26.4, 16.0, 67.0, 1.5, 0.85, srTrimMat, 6.2, tz);
    }

    // 3. UNMISTAKABLE TWIN 10-STORY CORINTHIAN-COLUMNED CLASSICAL TEMPLE TOWERS (67m -> 122.0m!)
    for (const tz of [-22.0, 21.2]) {
      const tx = 11.4;
      // Main 10-story square tower shaft (67m -> 96m, 15.2m x 15.2m)
      addBox(sr, 15.2, 29.0, 15.2, 67.0, srFacadeMat, tx, tz);
      // Carved limestone corner pilasters framing all 4 corners of each twin tower
      for (const ox of [-7.35, 7.35]) {
        for (const oz of [-7.35, 7.35]) {
          addBox(sr, 1.3, 30.0, 1.3, 67.0, srTrimMat, tx + ox, tz + oz);
        }
      }
      // Classical cornice & setback gallery tier (96m -> 103.5m)
      addBox(sr, 16.4, 1.4, 16.4, 95.4, srTrimMat, tx, tz);
      addBox(sr, 12.6, 7.2, 12.6, 96.5, srFacadeMat, tx, tz);
      addBox(sr, 13.8, 1.25, 13.8, 103.0, srTrimMat, tx, tz);
      addParapetRim(sr, 13.2, 13.2, 104.2, 1.15, 0.65, srTrimMat, tx, tz);

      // CORINTHIAN-COLUMNED CIRCULAR CLASSICAL TEMPLE CUPOLA (Lysicrates Monument: 104m -> 122.0m!)
      addCyl(sr, 5.7, 6.0, 2.2, 20, 104.0, srTrimMat, tx, tz); // Circular temple stylobate drum
      // Warm glowing temple lantern core nestled inside the Corinthian colonnade (0 extra DC!)
      addCyl(sr, 3.65, 3.65, 8.2, 16, 106.1, sharedWarmLobbyMat, tx, tz, false);
      // 12 Freestanding Fluted Corinthian Limestone Columns encircling the glowing core!
      const colR = 4.95;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const cx = tx + Math.cos(a) * colR;
        const cz = tz + Math.sin(a) * colR;
        addCyl(sr, 0.34, 0.40, 8.1, 10, 106.2, srTrimMat, cx, cz);
        addBox(sr, 0.95, 0.45, 0.95, 114.2, srTrimMat, cx, cz); // Corinthian capital
      }
      // Molded circular classical entablature & dentil cornice ring
      addCyl(sr, 5.75, 5.55, 1.45, 20, 114.5, srTrimMat, tx, tz);
      addCyl(sr, 5.2, 5.6, 0.65, 20, 115.95, srTrimMat, tx, tz);
      // Stepped sculpted stone & copper cupola roof (116.6m -> 119.3m)
      addCyl(sr, 1.6, 4.9, 2.7, 20, 116.6, srTrimMat, tx, tz, true, 0xe4dac6);
      // Patinated bronze temple lantern finial & glowing beacon reaching EXACT 122.0m!
      addCyl(sr, 0.72, 1.25, 1.35, 12, 119.2, srBronzeMat, tx, tz);
      const lanternOrb = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), sharedWarmLobbyMat);
      lanternOrb.position.set(tx, 120.85, tz);
      lanternOrb.castShadow = false;
      sr.add(lanternOrb);
      addCyl(sr, 0.10, 0.34, 0.95, 8, 121.05, srBronzeMat, tx, tz); // -> exact 122.0m!
    }

    // 4. CENTRAL PARK WEST GRAND DOORMAN CANOPY PORTAL (recessed cleanly into CPW facade, slope-grounded!)
    const cpwPortal = addGrandRevolvingPortal(sr, 18.6, 0.0, Math.PI * 0.5, 9.6, 7.4, {
      frameMat: srBronzeMat,
      surroundMat: srTrimMat,
      accentMat: srBronzeMat,
      accentTint: 0x8a7248,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.2,
      canopyY: 3.9,
    });
    cpwPortal.position.y = cpwEntryY;
  }

  // =========================================================================
  // 3A. THE DAKOTA (1 West 72nd St — BIN 1028637, 50.9m)
  //     Henry Janeway Hardenbergh's iconic German Renaissance buff-brick
  //     château around a central courtyard with steep dark-slate gables,
  //     copper finials, corner turrets & arched 72nd St carriageway portal!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.50955;
    const origin = latLonToLocal(40.776784, -73.976151);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const dak = placeAt(40.776784, -73.976151, rot, baseY);
    dak.name = "The_Dakota";
    dak.userData = { heroBin: 1028637, heroName: "The Dakota" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -31.0, 30.2, -31.2, 31.4);
    const skirtBot = Math.min(-2.4, minGround - 2.4);
    const entry72Y = sampleLocalGroundY(origin, baseY, rot, 0.0, 31.4, true);

    // 3 Museum-Grade German Renaissance Château Materials -> 3 DC total!
    const dakTrimSlateMat = createWeatheredStoneMaterial({
      color: 0xe6d4b5, // Warm yellow-buff sandstone trim (tinted to dark slate #3a434f on roof slopes!)
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.64,
      vertexColors: true,
      seed: 103.1,
    });
    const dakTex = makeFacadeTexture({
      bg: "#d2b68a", // Authentic warm yellow-ochre Dakota buff brick & Nova Scotia sandstone
      win: "#223040",
      winDeep: "#141d28",
      mullion: "#c4a77a",
      sill: "#e8d6b8",
      cols: 8,
      rows: 10,
      winW: 0.50,
      winH: 0.62,
      arched: "semicircular",
      seedOffset: 103,
    });
    const dakEm = makeFacadeTexture({
      lit: "#ffdf9c",
      cols: 8,
      rows: 10,
      winW: 0.50,
      winH: 0.62,
      arched: "semicircular",
      isEmissive: true,
      seedOffset: 103,
    });
    const dakFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: dakTex,
      emissive: 0xffdc96,
      emissiveMap: dakEm,
      roughness: 0.82,
      metalness: 0.04,
      weathering: 0.66,
      metricTile: [16, 30],
      roofMat: dakTrimSlateMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 103.2,
    });
    const dakCopperMat = createPatinaMetalMaterial({
      color: 0x5c9a86,
      roughness: 0.40,
      metalness: 0.48,
      patina: 0.74,
      patinaColor: 0x4b8f7a,
      envMapIntensity: 1.02,
      vertexColors: true,
      seed: 103.3,
    });

    const SLATE_TINT = 0x3b4450;
    const SANDSTONE_TINT = 0xdcc7a4;
    const IRON_TINT = 0x2a2f36;

    // 1. Hollow Square Château Footprint enclosing exact central courtyard (X[-13.3..+12.3], Z[-14.6..+15.5])
    //    Outer bounds: X[-31.1..+30.2], Z[-31.3..+31.5]
    const dakFullWings = [
      // [w, d, cx, cz]
      [17.6, 62.6, 21.4, 0.1],    // East wing (CPW)
      [17.6, 62.6, -22.2, 0.1],   // West wing
      [27.0, 16.6, -0.4, -23.0],  // North wing (73rd St)
    ];

    // Heavy rusticated sandstone plinth & foundation aprons for East, West & North wings
    for (const [w, d, cx, cz] of dakFullWings) {
      addBox(dak, w, 5.4 - skirtBot, d, skirtBot, dakTrimSlateMat, cx, cz, 0, true, SANDSTONE_TINT);
      addFoundationApron(dak, w, d, cx, cz, skirtBot, 0.05);
      // 7-story German Renaissance buff-brick body (5.4m -> 33.8m)
      addBox(dak, w - 0.3, 28.4, d - 0.3, 5.4, dakFacadeMat, cx, cz);
    }

    // South 72nd Street Wing (X[-13.9..+13.1], Z[+15.5..+31.5]):
    // Recessed ground-floor carriageway cavity (x in [-4.4..+3.6], y < 9.4m -> zMax = 28.2m) so the
    // iconic arched porte-cochère tunnel & wrought-iron carriage gates are cleanly open and visible!
    const archTopCutY = Math.max(9.4, entry72Y + 9.2);
    for (const [sw, scx] of [
      [9.5, -9.15], // West side of 72nd St carriageway (X[-13.9..-4.4])
      [9.5, 8.35],  // East side of 72nd St carriageway (X[+3.6..+13.1])
    ]) {
      addBox(dak, sw, 5.4 - skirtBot, 16.0, skirtBot, dakTrimSlateMat, scx, 23.5, 0, true, SANDSTONE_TINT);
      addFoundationApron(dak, sw, 16.0, scx, 23.5, skirtBot, 0.05);
      addBox(dak, sw - 0.2, archTopCutY - 5.4, 15.7, 5.4, dakFacadeMat, scx, 23.5);
    }
    // Recessed carriageway interior backing wall (X[-4.4..+3.6], Z[+15.5..+28.2])
    addBox(dak, 8.2, 5.4 - skirtBot, 12.7, skirtBot, dakTrimSlateMat, -0.4, 21.85, 0, true, SANDSTONE_TINT);
    addFoundationApron(dak, 8.2, 12.7, -0.4, 21.85, skirtBot, 0.05);
    addBox(dak, 8.0, archTopCutY - 5.4, 12.5, 5.4, dakFacadeMat, -0.4, 21.85);
    // Upper South 72nd Street facade spanning continuously above the carriageway arch (archTopCutY -> 33.8m)
    addBox(dak, 26.7, 33.8 - archTopCutY, 15.7, archTopCutY, dakFacadeMat, -0.4, 23.5);
    // Central landscaped courtyard stone paving & ornamental fountain ring
    addBox(dak, 26.2, 1.4 - skirtBot, 30.8, skirtBot, dakTrimSlateMat, -0.4, 0.4, 0, false, 0x9b9488);
    addCyl(dak, 3.2, 3.5, 0.85, 16, 1.4, dakTrimSlateMat, -0.4, 0.4, false, SANDSTONE_TINT);

    // Ornate carved sandstone horizontal stringcourses & overhanging château cornice belt!
    for (const cy of [12.8, 22.8, 33.0]) {
      const h = cy > 30 ? 1.35 : 0.75;
      addParapetRim(dak, 62.4, 63.8, cy, h, 1.15, dakTrimSlateMat, -0.45, 0.1, SANDSTONE_TINT);
    }

    // 2. STEEP DARK-SLATE CHÂTEAU MANSARD ROOFS surrounding the open courtyard (33.8m -> 43.4m)
    for (const [w, d, cx, cz] of [
      [18.2, 62.8, 21.4, 0.1],
      [18.2, 62.8, -22.2, 0.1],
      [27.4, 17.2, -0.4, -23.0],
      [27.4, 16.6, -0.4, 23.5],
    ]) {
      const roofW = w > d ? w - 6.0 : w - 7.4;
      const roofD = d > w ? d - 6.0 : d - 7.4;
      const mansard = new THREE.Mesh(makeMansardRoofGeo(w, d, roofW, roofD, 9.6), dakTrimSlateMat);
      mansard.position.set(cx, 33.8, cz);
      mansard.userData.tintColor = SLATE_TINT;
      mansard.castShadow = true;
      dak.add(mansard);
      // Decorative green-copper ridge cresting atop every mansard roof deck
      addParapetRim(dak, roofW + 0.4, roofD + 0.4, 43.35, 0.95, 0.25, dakCopperMat, cx, cz);
    }

    // 3. TOWERING GERMAN-RENAISSANCE STEPPED GABLES & COPPER FINIALS on all 4 facades!
    const gablePtsZ = [-18.5, 0.0, 18.5];
    for (const side of [-1, 1]) {
      const gx = side > 0 ? 30.0 : -30.8;
      for (const gz of gablePtsZ) {
        const gw = gz === 0 ? 14.5 : 9.4;
        const gh = gz === 0 ? 13.6 : 10.2;
        const gMesh = new THREE.Mesh(makePitchedRoofAlongX(2.4, gw, gh), dakTrimSlateMat);
        gMesh.position.set(gx - side * 1.1, 33.8, gz);
        gMesh.userData.tintColor = SANDSTONE_TINT;
        gMesh.castShadow = true;
        dak.add(gMesh);
        // Dark slate backing gable roof intersecting mansard
        const bMesh = new THREE.Mesh(makePitchedRoofAlongX(9.0, gw - 1.2, gh - 1.0), dakTrimSlateMat);
        bMesh.position.set(gx - side * 5.2, 33.8, gz);
        bMesh.userData.tintColor = SLATE_TINT;
        dak.add(bMesh);
        // Tall patinated copper gable finial reaching 50.9m on central gables!
        addCyl(dak, 0.10, 0.36, gz === 0 ? 3.5 : 2.6, 8, 33.8 + gh - 0.1, dakCopperMat, gx - side * 1.1, gz);
      }
    }
    const gablePtsX = [-18.0, -0.4, 17.5];
    for (const side of [-1, 1]) {
      const gz = side > 0 ? 31.2 : -31.0;
      for (const gx of gablePtsX) {
        const gw = Math.abs(gx) < 2 ? 14.8 : 9.4;
        const gh = Math.abs(gx) < 2 ? 13.6 : 10.2;
        const gMesh = new THREE.Mesh(makePitchedRoofAlongZ(gw, 2.4, gh), dakTrimSlateMat);
        gMesh.position.set(gx, 33.8, gz - side * 1.1);
        gMesh.userData.tintColor = SANDSTONE_TINT;
        gMesh.castShadow = true;
        dak.add(gMesh);
        const bMesh = new THREE.Mesh(makePitchedRoofAlongZ(gw - 1.2, 9.0, gh - 1.0), dakTrimSlateMat);
        bMesh.position.set(gx, 33.8, gz - side * 5.2);
        bMesh.userData.tintColor = SLATE_TINT;
        dak.add(bMesh);
        addCyl(dak, 0.10, 0.36, Math.abs(gx) < 2 ? 3.5 : 2.6, 8, 33.8 + gh - 0.1, dakCopperMat, gx, gz - side * 1.1);
      }
    }

    // 4. FOUR CORNER CHÂTEAU TURRETS WITH CONICAL DARK-SLATE ROOFS & COPPER SPIRES (50.9m, flush with lot line!)
    for (const sx of [-28.0, 27.1]) {
      for (const sz of [-28.2, 28.4]) {
        // Projecting circular stone corner turret shaft strictly inside verified DoITT bounds
        addCyl(dak, 2.75, 2.95, 35.8 - skirtBot, 12, skirtBot, dakTrimSlateMat, sx, sz, true, SANDSTONE_TINT);
        addCyl(dak, 3.05, 2.85, 1.1, 12, 35.2, dakTrimSlateMat, sx, sz, true, SANDSTONE_TINT);
        // Steep conical slate château turret roof (36.3m -> 47.4m)
        const cone = new THREE.Mesh(new THREE.ConeGeometry(3.05, 11.2, 12), dakTrimSlateMat);
        cone.position.set(sx, 36.3 + 5.6, sz);
        cone.userData.tintColor = SLATE_TINT;
        cone.castShadow = true;
        dak.add(cone);
        // Verdigris copper spire finial reaching exact 50.9m!
        addCyl(dak, 0.08, 0.35, 3.4, 8, 47.5, dakCopperMat, sx, sz);
      }
    }

    // 5. ICONIC 72ND STREET ARCHED CARRIAGEWAY PORTAL (open recessed porte-cochère Z[+28.2..+31.5], slope-grounded!)
    const archPortal = new THREE.Group();
    archPortal.position.set(-0.4, entry72Y, 30.2);
    dak.add(archPortal);
    // Paved carriageway drive floor & carved piers stopping cleanly at the arch springline (y = 5.05)
    addTintedBox(archPortal, 7.6, 0.55, 4.2, -0.48, sharedPortalStoneMat, 0, -0.1, 0x3b3f46, false);
    addBox(archPortal, 2.35, 5.6, 3.2, -0.5, dakTrimSlateMat, -4.525, -0.2, 0, true, SANDSTONE_TINT);
    addBox(archPortal, 2.35, 5.6, 3.2, -0.5, dakTrimSlateMat, 4.525, -0.2, 0, true, SANDSTONE_TINT);
    // Moulded impost blocks at arch springline + deep carved semicircular sandstone carriage arch (hollow r = 3.35m!)
    addBox(archPortal, 2.55, 0.36, 3.35, 4.88, dakTrimSlateMat, -4.525, -0.2, 0, true, SANDSTONE_TINT);
    addBox(archPortal, 2.55, 0.36, 3.35, 4.88, dakTrimSlateMat, 4.525, -0.2, 0, true, SANDSTONE_TINT);
    const carArch = new THREE.Mesh(makeSemicircularArchGeo(5.7, 3.35, 3.1), dakTrimSlateMat);
    carArch.position.set(0, 5.0, -0.2);
    carArch.userData.tintColor = SANDSTONE_TINT;
    carArch.castShadow = true;
    archPortal.add(carArch);
    // Carved sandstone keystone crowning the carriageway arch
    addBox(archPortal, 0.95, 1.35, 3.35, 9.55, dakTrimSlateMat, 0, -0.2, 0, true, SANDSTONE_TINT);
    // Recessed warmly-lit vaulted porte-cochère backdrop (z = 28.35, strictly in front of 28.2m backing wall!)
    addTintedBox(archPortal, 6.8, 5.1, 0.22, 0.05, sharedWarmLobbyMat, 0, -1.78, 0xffd288, false);
    const archGlow = new THREE.Mesh(makeSemicircularArchGeo(3.32, 0, 0.20), sharedWarmLobbyMat);
    archGlow.position.set(0, 5.0, -1.78);
    archGlow.castShadow = false;
    archPortal.add(archGlow);
    // Ornate dark wrought-iron carriage gates & vaulted transom bars cleanly visible inside the open archway!
    for (const gx of [-2.8, -2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1, 2.8]) {
      addBox(archPortal, 0.11, 4.8, 0.12, 0.08, dakCopperMat, gx, 0.35, 0, false, IRON_TINT);
    }
    addBox(archPortal, 6.7, 0.22, 0.18, 4.82, dakCopperMat, 0, 0.35, 0, false, IRON_TINT);
    addBox(archPortal, 6.7, 0.18, 0.16, 2.35, dakCopperMat, 0, 0.35, 0, false, IRON_TINT);
    addBox(archPortal, 6.7, 0.24, 0.18, 0.22, dakCopperMat, 0, 0.35, 0, false, IRON_TINT);
    // Decorative wrought-iron fanlight spokes radiating inside the open semicircular arch
    const ironRing = new THREE.Mesh(makeSemicircularArchGeo(3.32, 3.16, 0.14), dakCopperMat);
    ironRing.position.set(0, 5.0, 0.35);
    ironRing.userData.tintColor = IRON_TINT;
    archPortal.add(ironRing);
    for (let sp = 1; sp <= 5; sp++) {
      const a = (sp / 6) * Math.PI;
      addRibStrut(
        archPortal,
        [0, 5.0, 0.35],
        [Math.cos(a) * 3.24, 5.0 + Math.sin(a) * 3.24, 0.35],
        0.09,
        0.10,
        dakCopperMat,
        false,
        IRON_TINT
      );
    }
    // Paired sandstone sentinel gateposts & warm globes flanking the 72nd St carriageway
    for (const side of [-1, 1]) {
      addBox(archPortal, 0.85, 2.2, 0.85, -0.4, dakTrimSlateMat, side * 4.8, 1.45, 0, true, SANDSTONE_TINT);
      addCyl(dak, 0.09, 0.16, 1.4, 8, entry72Y + 1.8, dakCopperMat, -0.4 + side * 4.8, 31.65, false, IRON_TINT);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), sharedWarmLobbyMat);
      globe.position.set(side * 4.8, 3.35, 1.45);
      globe.castShadow = false;
      archPortal.add(globe);
    }
  }

  // =========================================================================
  // 3B. THE BERESFORD (211 Central Park West — BIN 1031141, 95.0m)
  //     Emery Roth's warm limestone & brick palace crowned by its 3
  //     unmistakable octagonal verdigris-copper-domed corner towers!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.504815;
    const origin = latLonToLocal(40.782574, -73.971884);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const ber = placeAt(40.782574, -73.971884, rot, baseY);
    ber.name = "The_Beresford";
    ber.userData = { heroBin: 1031141, heroName: "The Beresford" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -31.2, 26.4, -31.2, 30.4);
    const skirtBot = Math.min(-2.4, minGround - 2.4);
    const cpwEntryY = sampleLocalGroundY(origin, baseY, rot, 26.4, 0.0, true);
    const st81EntryY = sampleLocalGroundY(origin, baseY, rot, -2.0, 30.4, true);

    // 3 Museum-Grade Beresford Palazzo Materials -> 3 DC total!
    const berTrimMat = createWeatheredStoneMaterial({
      color: 0xeee4d2,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.56,
      vertexColors: true,
      seed: 104.1,
    });
    const berTex = makeFacadeTexture({
      bg: "#d5bea0",
      win: "#28394c",
      winDeep: "#182430",
      mullion: "#c7b092",
      sill: "#eee4d4",
      cols: 8,
      rows: 14,
      winW: 0.48,
      winH: 0.60,
      verticalRibs: true,
      ribWidth: 0.14,
      seedOffset: 104,
    });
    const berEm = makeFacadeTexture({
      lit: "#ffe19e",
      cols: 8,
      rows: 14,
      winW: 0.48,
      winH: 0.60,
      isEmissive: true,
      seedOffset: 104,
    });
    const berFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: berTex,
      emissive: 0xffdf9c,
      emissiveMap: berEm,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.58,
      metricTile: [18, 42],
      roofMat: berTrimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 104.2,
    });
    const berCopperMat = createPatinaMetalMaterial({
      color: 0x5ea690, // Iconic vibrant verdigris-copper patina of The Beresford's 3 octagonal domes!
      roughness: 0.38,
      metalness: 0.44,
      patina: 0.84,
      patinaColor: 0x4b947f,
      envMapIntensity: 1.04,
      vertexColors: true,
      seed: 104.3,
    });

    // Exact verified U-shaped DoITT footprint (X[-31.4..+26.5], Z[-31.4..+30.6]):
    const berWings = [
      [15.4, 61.6, 18.7, -0.4],     // CPW East spine (X[+11.0..+26.4])
      [55.8, 14.8, -1.6, -23.9],    // North 82nd St wing (Z[-31.3..-16.5])
      [57.4, 14.8, -2.4, 23.0],     // South 81st St wing (Z[+15.6..+30.4])
      [14.2, 12.0, -17.8, -10.5],   // NW court return
      [15.8, 12.0, -18.6, 9.6],     // SW court return
    ];

    // 1. Rusticated 3-Story Indiana Limestone Base (skirtBot -> 13.5m) + Main 16-Story Palazzo Body (13.5m -> 62.5m)
    for (const [w, d, cx, cz] of berWings) {
      addBox(ber, w, 13.5 - skirtBot, d, skirtBot, berTrimMat, cx, cz, 0, true, 0xeae0cc);
      addFoundationApron(ber, w, d, cx, cz, skirtBot, 0.05);
      addBox(ber, w - 0.35, 49.0, d - 0.35, 13.5, berFacadeMat, cx, cz);
    }
    // Projecting classical cornice belts & upper setback terrace parapets
    addBox(ber, 16.2, 1.15, 62.4, 12.8, berTrimMat, 18.7, -0.4);
    addBox(ber, 56.6, 1.15, 15.6, 12.8, berTrimMat, -1.6, -23.9);
    addBox(ber, 58.2, 1.15, 15.6, 12.8, berTrimMat, -2.4, 23.0);

    addParapetRim(ber, 15.6, 61.8, 62.4, 1.6, 0.9, berTrimMat, 18.7, -0.4);
    addParapetRim(ber, 56.0, 15.0, 62.4, 1.6, 0.9, berTrimMat, -1.6, -23.9);
    addParapetRim(ber, 57.6, 15.0, 62.4, 1.6, 0.9, berTrimMat, -2.4, 23.0);

    // Upper terraced penthouse setback links connecting the 3 corner towers (62.5m -> 71.0m)
    addBox(ber, 12.4, 8.5, 44.0, 62.5, berFacadeMat, 18.5, -0.4);
    addBox(ber, 40.0, 8.5, 12.0, 62.5, berFacadeMat, -2.0, 22.4);

    // 2. THREE UNMISTAKABLE OCTAGONAL VERDIGRIS-COPPER-DOMED CORNER TOWERS (62.5m -> 95.0m!)
    //    Exact real-world placement: SE (CPW & 81st), NE (CPW & 82nd), SW (81st St West)!
    const berTowers = [
      [18.8, 22.4],  // SE Corner (CPW & 81st St)
      [18.8, -23.2], // NE Corner (CPW & 82nd St)
      [-23.2, 22.4], // SW Corner (W 81st St)
    ];
    for (const [tx, tz] of berTowers) {
      // Square stepped brick-and-limestone tower shaft (62.5m -> 78.8m)
      addBox(ber, 13.6, 16.3, 13.6, 62.5, berFacadeMat, tx, tz);
      for (const ox of [-6.6, 6.6]) {
        for (const oz of [-6.6, 6.6]) {
          addBox(ber, 1.15, 17.0, 1.15, 62.5, berTrimMat, tx + ox, tz + oz);
        }
      }
      addBox(ber, 14.8, 1.35, 14.8, 78.2, berTrimMat, tx, tz);
      // Recessed transition attic plinth (79.4m -> 81.8m)
      addBox(ber, 11.4, 2.4, 11.4, 79.4, berTrimMat, tx, tz);

      // Iconic Octagonal Limestone Lantern Drum with 8 corner pilasters & glowing windows (81.8m -> 86.4m)
      addCyl(ber, 5.65, 5.85, 4.6, 8, 81.8, berTrimMat, tx, tz);
      addCyl(ber, 5.15, 5.15, 2.8, 8, 82.6, sharedWarmLobbyMat, tx, tz, false);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        addBox(ber, 0.72, 4.8, 0.72, 81.8, berTrimMat, tx + Math.cos(a) * 5.45, tz + Math.sin(a) * 5.45, a);
      }
      addCyl(ber, 6.05, 5.85, 0.85, 8, 86.2, berTrimMat, tx, tz);

      // UNMISTAKABLE SCULPTED TWO-TIER OCTAGONAL VERDIGRIS-COPPER DOME (87.0m -> 92.6m!)
      addCyl(ber, 4.45, 5.75, 2.8, 8, 87.0, berCopperMat, tx, tz);
      addCyl(ber, 1.65, 4.45, 2.9, 8, 89.75, berCopperMat, tx, tz);
      // Crisp vertical standing-seam dome hip ribs along all 8 octagonal corners
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        addRibStrut(
          ber,
          [tx + Math.cos(a) * 5.6, 87.0, tz + Math.sin(a) * 5.6],
          [tx + Math.cos(a) * 1.55, 92.6, tz + Math.sin(a) * 1.55],
          0.22,
          0.26,
          berCopperMat,
          false,
          0x467e6d
        );
      }
      // Octagonal copper cupola lantern & finial spire reaching EXACT 95.0m!
      addCyl(ber, 0.85, 1.35, 1.25, 8, 92.55, berCopperMat, tx, tz);
      addCyl(ber, 0.08, 0.30, 1.20, 8, 93.80, berCopperMat, tx, tz); // -> exact 95.0m!
    }

    // 3. CPW (East) & 81st Street (South) Grand Doorman Limestone & Bronze Portals (recessed cleanly, slope-grounded!)
    const berCpwPortal = addGrandRevolvingPortal(ber, 24.7, 0.0, Math.PI * 0.5, 9.2, 7.2, {
      frameMat: berCopperMat,
      frameTint: 0x3b352c,
      surroundMat: berTrimMat,
      accentMat: berCopperMat,
      accentTint: 0x5c8c7c,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.2,
      canopyY: 3.85,
    });
    berCpwPortal.position.y = cpwEntryY;

    const ber81Portal = addGrandRevolvingPortal(ber, -2.0, 28.8, 0.0, 8.4, 6.8, {
      frameMat: berCopperMat,
      frameTint: 0x3b352c,
      surroundMat: berTrimMat,
      style: "deco",
      revolvingCount: 1,
      canopyDepth: 2.1,
      canopyY: 3.75,
    });
    ber81Portal.position.y = st81EntryY;
  }

  // =========================================================================
  // 4A. THE ELDORADO (300 Central Park West — BIN 1031607, 106.0m)
  //     Emery Roth / Margon & Holder iconic Art Deco twin metallic-spire
  //     setback towers framing the Central Park Reservoir!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.506546;
    const origin = latLonToLocal(40.788353, -73.967675);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const eld = placeAt(40.788353, -73.967675, rot, baseY);
    eld.name = "The_Eldorado";
    eld.userData = { heroBin: 1031607, heroName: "The Eldorado" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -30.5, 26.6, -30.8, 30.2);
    const skirtBot = Math.min(-2.4, minGround - 2.4);
    const cpwEntryY = sampleLocalGroundY(origin, baseY, rot, 26.7, 0.0, true);

    // 3 Museum-Grade Art Deco Materials -> 3 DC total!
    const eldTrimMat = createWeatheredStoneMaterial({
      color: 0xeae0ce,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.54,
      vertexColors: true,
      seed: 105.1,
    });
    const eldFacadeMat = createWeatheredStoneMaterial({
      color: 0xf7eedf,
      map: textures.decoTex,
      emissive: 0xffe09c,
      emissiveMap: textures.decoEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.54,
      metricTile: [18, 42],
      roofMat: eldTrimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 105.2,
    });
    const eldSilverMat = createPatinaMetalMaterial({
      color: 0xdde5ee, // Gleaming Art Deco brushed silver-nickel spires & geometric trim!
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.42,
      vertexColors: true,
      seed: 105.3,
    });

    // Exact verified U-shaped DoITT footprint (X[-30.7..+26.8], Z[-30.9..+30.3]):
    const eldWings = [
      [16.4, 60.8, 18.4, -0.3],     // CPW East spine
      [55.2, 16.4, -1.0, -22.5],    // North 91st St wing
      [57.0, 16.4, -1.9, 22.0],     // South 90th St wing
      [14.8, 13.0, -18.5, -7.5],    // NW court return
      [17.0, 8.6, -19.5, 9.4],      // SW court return
    ];

    // 1. 3-Story Cast-Stone Art Deco Base (skirtBot -> 12.8m) & 16-Story Main Palazzo (12.8m -> 58.5m)
    for (const [w, d, cx, cz] of eldWings) {
      addBox(eld, w, 12.8 - skirtBot, d, skirtBot, eldTrimMat, cx, cz, 0, true, 0xe4dac6);
      addFoundationApron(eld, w, d, cx, cz, skirtBot, 0.05);
      addBox(eld, w - 0.35, 45.7, d - 0.35, 12.8, eldFacadeMat, cx, cz);
    }
    // Art Deco fluted vertical stone ribs along CPW facade + stepped terrace parapets
    for (const pz of [-29.0, -21.0, -13.0, -5.0, 5.0, 13.0, 21.0, 29.0]) {
      addBox(eld, 0.85, 46.5, 1.15, 12.8, eldTrimMat, 26.5, pz, 0, false);
    }
    addParapetRim(eld, 16.6, 61.0, 58.4, 1.6, 0.9, eldTrimMat, 18.4, -0.3);
    addParapetRim(eld, 55.4, 16.6, 58.4, 1.6, 0.9, eldTrimMat, -1.0, -22.5);
    addParapetRim(eld, 57.2, 16.6, 58.4, 1.6, 0.9, eldTrimMat, -1.9, 22.0);

    // Connecting Art Deco stepped setback shoulders (58.5m -> 66.5m)
    for (const tz of [-22.2, 21.8]) {
      addBox(eld, 24.0, 8.0, 15.2, 58.5, eldFacadeMat, 12.5, tz);
      addParapetRim(eld, 24.4, 15.6, 66.5, 1.4, 0.85, eldTrimMat, 12.5, tz);
    }

    // 2. ICONIC ART DECO TWIN METALLIC-SPIRE SETBACK TOWERS (66.5m -> 106.0m!)
    for (const tz of [-22.2, 21.8]) {
      const tx = 18.2;
      // Tier 1 Art Deco tower shaft (66.5m -> 84.5m, 14.4m x 14.4m)
      addBox(eld, 14.4, 18.0, 14.4, 66.5, eldFacadeMat, tx, tz);
      // Geometric Art Deco stepped corner fins & vertical silver accents
      for (const ox of [-7.1, 7.1]) {
        for (const oz of [-7.1, 7.1]) {
          addBox(eld, 1.25, 20.5, 1.25, 66.5, eldTrimMat, tx + ox, tz + oz);
          addBox(eld, 0.45, 2.2, 0.45, 87.0, eldSilverMat, tx + ox, tz + oz);
        }
      }
      addParapetRim(eld, 14.8, 14.8, 84.5, 1.4, 0.8, eldTrimMat, tx, tz);

      // Tier 2 Art Deco geometric setback crown (84.5m -> 92.8m, 10.6m x 10.6m)
      addBox(eld, 10.6, 8.3, 10.6, 84.5, eldFacadeMat, tx, tz);
      // Glowing warm Art Deco top gallery ribbon around setback crown (0 extra DC!)
      addBox(eld, 10.85, 1.25, 10.85, 91.2, sharedWarmLobbyMat, tx, tz, 0, false);
      addBox(eld, 11.4, 0.9, 11.4, 92.5, eldTrimMat, tx, tz);

      // Tier 3 Iconic Stepped Metallic-Bronze/Silver Art Deco Cap & Pinnacle Spire (93.4m -> 106.0m!)
      addBox(eld, 7.6, 3.6, 7.6, 93.4, eldTrimMat, tx, tz, 0, true, 0xd8d0c2);
      // 4 protruding metallic Art Deco winged fins flanking the silver spire base
      for (const [fx, fz, fw, fd] of [
        [0, 3.9, 1.1, 1.4],
        [0, -3.9, 1.1, 1.4],
        [3.9, 0, 1.4, 1.1],
        [-3.9, 0, 1.4, 1.1],
      ]) {
        addBox(eld, fw, 5.4, fd, 93.4, eldSilverMat, tx + fx, tz + fz);
      }
      // Sculpted octagonal brushed-silver Art Deco crown lantern & needle spire -> EXACT 106.0m!
      addCyl(eld, 2.4, 3.4, 2.6, 8, 97.0, eldSilverMat, tx, tz);
      addCyl(eld, 0.95, 2.3, 2.4, 8, 99.6, eldSilverMat, tx, tz);
      addCyl(eld, 0.10, 0.72, 4.0, 8, 102.0, eldSilverMat, tx, tz); // -> exact 106.0m!
    }

    // 3. CPW GRAND ART DECO SILVER-AND-BRONZE MARQUEE PORTAL (recessed cleanly, slope-grounded!)
    const eldPortal = addGrandRevolvingPortal(eld, 25.0, 0.0, Math.PI * 0.5, 9.8, 7.6, {
      frameMat: eldSilverMat,
      frameTint: 0xc2ccd6,
      surroundMat: eldTrimMat,
      accentMat: eldSilverMat,
      accentTint: 0xd8ba74,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.2,
      canopyY: 3.95,
    });
    eldPortal.position.y = cpwEntryY;
  }

  // =========================================================================
  // 4B. AMERICAN MUSEUM OF NATURAL HISTORY — MAIN CAMPUS (200 CPW, BIN 1083846)
  //     Monumental Romanesque Revival rose-granite castle wings along 77th St
  //     (with twin circular conical corner turrets & grand Romanesque portal)
  //     + John Russell Pope's Beaux-Arts Milford-granite Theodore Roosevelt
  //     Memorial central triumphal arch & broad slope-aware CPW grand steps!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.503744;
    const origin = latLonToLocal(40.780966, -73.974069);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const amnh = placeAt(40.780966, -73.974069, rot, baseY);
    amnh.name = "American_Museum_of_Natural_History";
    amnh.userData = { heroBin: 1083846, heroName: "American Museum of Natural History" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -126, 89, -118, 82);
    const skirtBot = Math.min(-3.2, minGround - 2.4);

    // 3 Museum-Grade AMNH Materials -> 3 DC total!
    const amnhStoneMat = createWeatheredStoneMaterial({
      color: 0xeee4d6, // Brightest base for vertexColors: Milford pink-granite + rose-granite + dark slate roof!
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.62,
      vertexColors: true,
      seed: 106.1,
    });
    const amnhGlassMat = createImperfectGlassMaterial({
      color: 0x7298b8,
      emissive: 0xffdf9e,
      roughness: 0.08,
      metalness: 0.56,
      envMapIntensity: 1.62,
      paneW: 2.4,
      paneH: 3.4,
      rollerWave: 0.90,
      iridescence: 0.30,
      nightEmissives,
      baseIntensity: 1.35,
      seed: 106.2,
    });
    const amnhMetalMat = createPatinaMetalMaterial({
      color: 0x628c7c,
      roughness: 0.36,
      metalness: 0.54,
      patina: 0.42,
      patinaColor: 0x4e8b77,
      envMapIntensity: 1.15,
      vertexColors: true,
      seed: 106.3,
    });

    const MILFORD_BEAUX = 0xe3d7c9; // Pale pinkish-grey Milford granite (Theodore Roosevelt Memorial!)
    const ROSE_GRANITE = 0xb87a68;  // Warm Romanesque Revival reddish-rose granite (77th St castle!)
    const CREAM_WING = 0xdacdb8;    // Historic inner gallery masonry
    const SLATE_ROOF = 0x3b4450;    // Steep dark slate pitched Romanesque roofs
    const BRONZE_DARK = 0x4a3b2a;   // Classical bronze doors, railings & equestrian monument

    // --- PART 1: THEODORE ROOSEVELT MEMORIAL (CPW East Beaux-Arts Pavilion: X[+46..+89], Z[-56..-9]) ---
    // Sample exact sloped Central Park West sidewalk across the 34m Roosevelt Memorial Grand Steps!
    const cpwC = sampleLocalGroundY(origin, baseY, rot, 91.5, -38.0, true);
    const cpwN = sampleLocalGroundY(origin, baseY, rot, 91.5, -54.0, true);
    const cpwS = sampleLocalGroundY(origin, baseY, rot, 91.5, -22.0, true);
    const stepsBotY = Math.min(cpwC, cpwS, cpwN) - 0.12;
    const porticoY = Math.max(cpwC + 2.8, cpwN + 2.2);
    const amnhSteps = Math.max(10, Math.round((porticoY - stepsBotY) / 0.22));
    const amnhStepRise = (porticoY - stepsBotY) / amnhSteps;

    // Main Beaux-Arts Roosevelt Memorial mass (X[+45..+81.2], Z[-66..-9], h = 30.5m)
    addBox(amnh, 36.2, 30.5 - skirtBot, 57.0, skirtBot, amnhStoneMat, 63.1, -37.5, 0, true, MILFORD_BEAUX);
    addFoundationApron(amnh, 36.2, 57.0, 63.1, -37.5, skirtBot, 0.05);
    // Projecting Central Triumphal Arch Pavilion matching exact DoITT bump (X[+81.0..+89.0], Z[-55.6..-20.2]):
    // Recessed central arch bay backing wall stops at xMax = 86.8 so the glazed triumphal arch window
    // and ALL 3 bronze entrance doors sit deeply recessed and 100% exposed inside the triumphal arch!
    addBox(amnh, 5.8, 31.8 - skirtBot, 35.4, skirtBot, amnhStoneMat, 83.9, -37.9, 0, true, MILFORD_BEAUX);
    // Flanking solid North (Z[-55.6..-45.1]) & South (Z[-30.7..-20.2]) Triumphal Arch piers extending to x = 89.0
    addBox(amnh, 8.0, 31.8 - skirtBot, 10.5, skirtBot, amnhStoneMat, 85.0, -50.35, 0, true, MILFORD_BEAUX);
    addBox(amnh, 8.0, 31.8 - skirtBot, 10.5, skirtBot, amnhStoneMat, 85.0, -25.45, 0, true, MILFORD_BEAUX);
    // Solid stone attic spandrel spanning cleanly ABOVE the semicircular arch extrados (y = 24.8..31.8m)
    addBox(amnh, 8.0, 7.0, 15.0, 24.8, amnhStoneMat, 85.0, -37.9, 0, true, MILFORD_BEAUX);
    addFoundationApron(amnh, 8.0, 35.4, 85.0, -37.9, skirtBot, 0.05);
    // Classical overhanging attic entablature & frieze over Roosevelt Memorial
    addBox(amnh, 9.6, 3.6, 37.0, 28.4, amnhStoneMat, 85.2, -37.9, 0, true, 0xeadfd2);
    // Raised barrel-vaulted Roosevelt Rotunda clerestory roof behind the arch (up to 36.5m)
    addBox(amnh, 28.0, 6.2, 34.0, 30.2, amnhStoneMat, 63.0, -37.9, 0, true, MILFORD_BEAUX);

    // MONUMENTAL CENTRAL ROMAN TRIUMPHAL ARCH facing Central Park West (+X)!
    const triArchRim = makeSemicircularArchGeo(9.4, 7.2, 2.4);
    triArchRim.rotateY(Math.PI * 0.5);
    const triArchMesh = new THREE.Mesh(triArchRim, amnhStoneMat);
    triArchMesh.position.set(88.0, 17.5, -37.9);
    triArchMesh.userData.tintColor = 0xebe1d5;
    triArchMesh.castShadow = true;
    amnh.add(triArchMesh);
    // Deep recessed glazed triumphal arch window (proud of x=86.8 backing wall, recessed behind x=89.0 piers!)
    const triArchGlass = makeSemicircularArchGeo(7.25, 0, 0.55);
    triArchGlass.rotateY(Math.PI * 0.5);
    const triGlassM = new THREE.Mesh(triArchGlass, amnhGlassMat);
    triGlassM.position.set(87.12, 17.5, -37.9);
    amnh.add(triGlassM);
    // Crisp classical stone transom lintel separating the 3 bronze doors below from the soaring arch window above!
    const archTransomY = porticoY + 6.9;
    addBox(amnh, 1.4, 0.72, 14.8, archTransomY - 0.1, amnhStoneMat, 87.55, -37.9, 0, true, 0xebe1d5);
    const upperArchGlassH = Math.max(2.0, 17.5 - (archTransomY + 0.5));
    addBox(amnh, 0.55, upperArchGlassH, 14.4, archTransomY + 0.5, amnhGlassMat, 87.12, -37.9, 0, false);
    // Vertical & horizontal bronze mullions articulating the great Roosevelt Triumphal Arch window
    for (const mz of [-42.6, -40.2, -37.9, -35.6, -33.2]) {
      const mH = upperArchGlassH + Math.sqrt(Math.max(0, 7.2 * 7.2 - (mz + 37.9) * (mz + 37.9)));
      addBox(amnh, 0.24, mH, 0.20, archTransomY + 0.5, amnhMetalMat, 87.48, mz, 0, false, BRONZE_DARK);
    }
    for (const my of [archTransomY + 3.6, 17.5, 21.0]) {
      const halfSpan = my > 17.5 ? Math.sqrt(Math.max(1.0, 7.2 * 7.2 - (my - 17.5) * (my - 17.5))) : 7.2;
      addBox(amnh, 0.24, 0.22, halfSpan * 2.0, my, amnhMetalMat, 87.48, -37.9, 0, false, BRONZE_DARK);
    }
    // 4 Colossal Fluted Ionic Granite Columns flanking the Triumphal Arch + Attic Statue Pedestals!
    for (const cz of [-51.6, -47.2, -28.6, -24.2]) {
      addBox(amnh, 2.6, porticoY + 1.4 - skirtBot, 2.6, skirtBot, amnhStoneMat, 89.0, cz, 0, true, MILFORD_BEAUX);
      const colBot = porticoY + 1.4;
      const colH = Math.max(12.0, 26.8 - colBot);
      addCyl(amnh, 0.92, 1.08, colH, 14, colBot, amnhStoneMat, 89.0, cz, true, 0xebe1d5);
      addBox(amnh, 2.6, 1.5, 2.6, 26.8, amnhStoneMat, 89.0, cz, 0, true, 0xebe1d5);
      // Classical sculpted explorer statue pedestal crowning the attic parapet
      addBox(amnh, 1.6, 2.8, 1.6, 32.0, amnhStoneMat, 88.8, cz, 0, true, 0xe4d9cb);
    }

    // BROAD SLOPE-AWARE CPW GRAND STEPS descending cleanly from Roosevelt Memorial to CPW sidewalk!
    // Portals at portalZ = -2.2 -> X = 87.0 (proud of 86.8 backing wall, cleanly framed inside the Triumphal Arch!)
    addClassicalMonumentSteps(amnh, 89.2, -37.9, Math.PI * 0.5, 32.0, amnhSteps, 0.46, amnhStepRise, {
      baseY: stepsBotY,
      stoneMat: amnhStoneMat,
      stoneTint: 0xd4cabd,
      portalMat: amnhStoneMat,
      portalTint: MILFORD_BEAUX,
      bronzeMat: amnhMetalMat,
      bronzeTint: BRONZE_DARK,
      cheekWidth: 1.5,
      cheekMinHeightPos: Math.max(1.35, cpwN - stepsBotY + 1.05),
      cheekMinHeightNeg: Math.max(1.35, cpwS - stepsBotY + 1.05),
      sidewalkYAtLocalX: (rx) => sampleLocalGroundY(origin, baseY, rot, 91.5, -37.9 - rx, true) - stepsBotY,
      landingDepth: 1.2,
      portalZ: -2.2,
      portalCount: 3,
      portalSpacing: 4.8,
      portalWidth: 3.3,
      portalHeight: 4.7,
      archStyle: "semicircular",
    });

    // --- PART 2: NORTH & SOUTH CPW BEAUX-ARTS WINGS (X[+45..+75.8]) ---
    // North CPW wing (Z[-113.5..-66], matching exact DoITT rectangle!)
    addBox(amnh, 30.5, 24.5 - skirtBot, 48.0, skirtBot, amnhStoneMat, 60.4, -89.8, 0, true, MILFORD_BEAUX);
    addBox(amnh, 33.0, 22.0 - skirtBot, 37.0, skirtBot, amnhStoneMat, 28.8, -89.8, 0, true, CREAM_WING);
    addFoundationApron(amnh, 63.0, 48.0, 44.0, -89.8, skirtBot, 0.05);
    addParapetRim(amnh, 31.0, 48.4, 24.5, 1.5, 1.0, amnhStoneMat, 60.4, -89.8, MILFORD_BEAUX);
    // South CPW wing (Z[-9..+59.5]) connecting Roosevelt Memorial to SE Romanesque corner tower
    addBox(amnh, 30.5, 25.0 - skirtBot, 68.5, skirtBot, amnhStoneMat, 60.4, 25.2, 0, true, MILFORD_BEAUX);
    addFoundationApron(amnh, 30.5, 68.5, 60.4, 25.2, skirtBot, 0.05);
    addParapetRim(amnh, 31.0, 68.8, 25.0, 1.5, 1.0, amnhStoneMat, 60.4, 25.2, MILFORD_BEAUX);
    // Rhythmic classical recessed museum windows along North & South CPW wings
    for (const wz of [-106, -96, -86, -76, 4, 15, 26, 37, 48]) {
      addBox(amnh, 0.45, 11.5, 4.2, 8.5, amnhGlassMat, 75.8, wz, 0, false);
    }

    // --- PART 3: SOUTH 77TH STREET ROMANESQUE REVIVAL ROSE-GRANITE CASTLE WING (205m long!) ---
    // Fits strictly inside DoITT Z[+35..+63.5], X[-121..+79]
    addBox(amnh, 198.0, 24.8 - skirtBot, 27.0, skirtBot, amnhStoneMat, -21.0, 46.5, 0, true, ROSE_GRANITE);
    addFoundationApron(amnh, 198.0, 27.0, -21.0, 46.5, skirtBot, 0.05);
    // Steep dark-slate Romanesque Revival pitched roof along the 77th St castle wing (24.8m -> 32.8m)
    const st77Roof = new THREE.Mesh(makePitchedRoofAlongX(196.0, 26.8, 8.0), amnhStoneMat);
    st77Roof.position.set(-21.0, 24.8, 46.5);
    st77Roof.userData.tintColor = SLATE_ROOF;
    st77Roof.castShadow = true;
    amnh.add(st77Roof);
    // Rhythmic Romanesque arched gallery windows along 77th Street
    for (let wx = -108; wx <= 64; wx += 12) {
      if (wx > -46 && wx < 6) continue; // Reserved for central 77th St porte-cochère pavilion
      addBox(amnh, 4.2, 10.2, 0.55, 8.8, amnhGlassMat, wx, 60.1, 0, false);
    }

    // ICONIC TWIN CIRCULAR CONICAL-ROOFED CORNER TURRET PAVILIONS (EXACT DoITT circles!)
    //   SE Corner (77th & CPW): (80.8, 65.2, r=6.3m)
    //   SW Corner (77th & Columbus Ave): (-122.1, 64.6, r=6.3m)
    for (const [tx, tz] of [
      [80.8, 65.2],
      [-122.1, 64.6],
    ]) {
      addFoundationCylApron(amnh, 6.5, 6.5, 20, tx, tz, skirtBot, 0.05);
      addCyl(amnh, 6.2, 6.4, 28.5 - skirtBot, 20, skirtBot, amnhStoneMat, tx, tz, true, ROSE_GRANITE);
      addCyl(amnh, 6.65, 6.45, 1.2, 20, 28.2, amnhStoneMat, tx, tz, true, 0xc98c78);
      // Steep Romanesque conical dark-slate witch-hat turret roof + patinated copper finial!
      const turretCone = new THREE.Mesh(new THREE.ConeGeometry(6.65, 12.2, 20), amnhStoneMat);
      turretCone.position.set(tx, 29.4 + 6.1, tz);
      turretCone.userData.tintColor = SLATE_ROOF;
      turretCone.castShadow = true;
      amnh.add(turretCone);
      addCyl(amnh, 0.12, 0.45, 2.8, 8, 41.5, amnhMetalMat, tx, tz);
    }

    // Historic 77th Street Central Romanesque Arched Pavilion & Flanking Twin Turrets (exact DoITT coords!)
    addBox(amnh, 34.0, 29.5 - skirtBot, 22.0, skirtBot, amnhStoneMat, -20.5, 68.5, 0, true, ROSE_GRANITE);
    addFoundationApron(amnh, 34.0, 22.0, -20.5, 68.5, skirtBot, 0.05);
    const cen77Gable = new THREE.Mesh(makePitchedRoofAlongZ(34.6, 22.6, 9.6), amnhStoneMat);
    cen77Gable.position.set(-20.5, 29.5, 68.5);
    cen77Gable.userData.tintColor = SLATE_ROOF;
    cen77Gable.castShadow = true;
    amnh.add(cen77Gable);
    // Flanking cylindrical turrets at exact DoITT bumps (0.8, 66.5) & (-42.2, 66.5)
    for (const tx of [0.8, -42.2]) {
      addCyl(amnh, 4.3, 4.5, 31.2 - skirtBot, 16, skirtBot, amnhStoneMat, tx, 66.5, true, ROSE_GRANITE);
      const smCone = new THREE.Mesh(new THREE.ConeGeometry(4.65, 9.4, 16), amnhStoneMat);
      smCone.position.set(tx, 31.2 + 4.7, 66.5);
      smCone.userData.tintColor = SLATE_ROOF;
      amnh.add(smCone);
    }
    // Deep Romanesque arched 77th St entrance arch
    const romArch = new THREE.Mesh(makeSemicircularArchGeo(6.2, 4.4, 2.0), amnhStoneMat);
    romArch.position.set(-20.5, 7.2, 79.6);
    romArch.userData.tintColor = 0xc68874;
    amnh.add(romArch);
    addBox(amnh, 8.6, 7.0, 0.5, 0.2, amnhGlassMat, -20.5, 79.1, 0, false);

    // --- PART 4: INTERIOR MUSEUM GALLERY CAMPUS & CENTRAL TOWER (reaching EXACT 44.8m DoITT height!) ---
    // Central spine & halls strictly inside DoITT (X[-35..+45], Z[-47..+38])
    addBox(amnh, 79.0, 26.0 - skirtBot, 84.0, skirtBot, amnhStoneMat, 5.0, -4.5, 0, true, CREAM_WING);
    addFoundationApron(amnh, 79.0, 84.0, 5.0, -4.5, skirtBot, 0.05);
    // West Columbus Ave historic gallery wing (X[-116..-35], Z[-10..+36])
    addBox(amnh, 81.0, 24.0 - skirtBot, 45.0, skirtBot, amnhStoneMat, -75.5, 13.0, 0, true, ROSE_GRANITE);
    addFoundationApron(amnh, 81.0, 45.0, -75.5, 13.0, skirtBot, 0.05);
    const westRoof = new THREE.Mesh(makePitchedRoofAlongX(80.0, 44.0, 6.8), amnhStoneMat);
    westRoof.position.set(-75.5, 24.0, 13.0);
    westRoof.userData.tintColor = SLATE_ROOF;
    amnh.add(westRoof);
    // Elevated central Museum Collection/Library Core Pavilion & Skylight Atrium reaching EXACT 44.8m!
    addBox(amnh, 36.0, 15.8, 34.0, 26.0, amnhStoneMat, -4.0, -4.0, 0, true, 0xd8cbb6);
    addParapetRim(amnh, 36.6, 34.6, 41.8, 1.4, 1.1, amnhStoneMat, -4.0, -4.0, 0xd8cbb6);
    const topSkylight = new THREE.Mesh(makeMansardRoofGeo(24.0, 22.0, 14.0, 12.0, 3.0), amnhGlassMat);
    topSkylight.position.set(-4.0, 41.8, -4.0); // 41.8 + 3.0 = EXACT 44.8m!
    amnh.add(topSkylight);
  }

  // =========================================================================
  // 4C. AMNH ROSE CENTER FOR EARTH AND SPACE (BIN 1090575, 36.6m)
  //     Polshek Partnership's breathtaking crystal structural glass cube
  //     enclosing its giant suspended white Hayden Planetarium sphere!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.492073;
    const origin = latLonToLocal(40.78162, -73.974173);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const rose = placeAt(40.78162, -73.974173, rot, baseY);
    rose.name = "AMNH_Rose_Center";
    rose.userData = { heroBin: 1090575, heroName: "AMNH Rose Center for Earth and Space" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -72, 86, -48, 62);
    const skirtBot = Math.min(-2.4, minGround - 2.4);
    const entry81Y = sampleLocalGroundY(origin, baseY, rot, 5.5, -48.5, true);

    // 3 Museum-Grade Rose Center Materials -> 3 DC total!
    // 1. Ultra-clear transparent imperfect crystal glass cube (so the suspended white sphere glows visibly inside!)
    const roseCrystalGlassMat = createImperfectGlassMaterial({
      color: 0xdcf2ff,
      emissive: 0x8ec4e8,
      roughness: 0.05,
      metalness: 0.52,
      envMapIntensity: 1.88,
      paneW: 2.8,
      paneH: 3.2,
      rollerWave: 0.65,
      iridescence: 0.42,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      side: THREE.DoubleSide,
      nightEmissives,
      dayBase: 0.04,
      baseIntensity: 0.55,
      seed: 107.1,
    });
    // 2. Brushed structural steel space-frame curtain-wall grid & tripod sphere supports
    const roseSteelMat = createPatinaMetalMaterial({
      color: 0xe6edf4,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.40,
      vertexColors: true,
      seed: 107.2,
    });
    // 3. Smooth luminous alabaster-white Hayden Planetarium Sphere + granite/limestone museum base wings
    const roseSphereStoneMat = createWeatheredStoneMaterial({
      color: 0xf8f9fb, // Pure alabaster-white for Hayden Planetarium Sphere; tinted down for granite wings!
      emissive: 0xfff0d6,
      roughness: 0.52,
      metalness: 0.06,
      weathering: 0.14,
      vertexColors: true,
      nightEmissives,
      dayBase: 0.04,
      baseIntensity: 0.58,
      seed: 107.3,
    });

    // Exact verified DoITT North 81st St glass cube block: X[-44..+55], Z[-48.5..-11.0]
    // Center the iconic 35m x 35m x 35.6m Crystal Glass Cube at (cx = +5.5, cz = -29.8) -> X[-12..+23], Z[-47.3..-12.3]
    const cX = 5.5;
    const cZ = -29.8;
    const cubeW = 35.0;
    const cubeD = 35.0;
    const cubeH = 35.0;

    // 1. Dark-Granite Raised Floor Plinth inside the Cube & Arthur Ross Terrace flanks
    addBox(rose, cubeW + 1.0, 1.2 - skirtBot, cubeD + 1.0, skirtBot, roseSphereStoneMat, cX, cZ, 0, true, 0x62666c);
    addFoundationApron(rose, cubeW + 1.0, cubeD + 1.0, cX, cZ, skirtBot, 0.05);
    // Flanking West & East Arthur Ross Terrace / Planet Earth plinth wings strictly inside X[-44..+55], Z[-47..-11]
    addBox(rose, 31.0, 10.5 - skirtBot, 35.0, skirtBot, roseSphereStoneMat, -28.0, -29.0, 0, true, 0xd8cec0);
    addFoundationApron(rose, 31.0, 35.0, -28.0, -29.0, skirtBot, 0.05);
    addBox(rose, 31.5, 11.2 - skirtBot, 35.5, skirtBot, roseSphereStoneMat, 39.2, -29.5, 0, true, 0xd8cec0);
    addFoundationApron(rose, 31.5, 35.5, 39.2, -29.5, skirtBot, 0.05);

    // 2. GIANT SUSPENDED ALABASTER-WHITE HAYDEN PLANETARIUM SPHERE (25.6m diameter!)
    const sphereR = 12.8;
    const sphereCenterY = 18.6;
    const haydenSphere = new THREE.Mesh(new THREE.SphereGeometry(sphereR, 32, 22), roseSphereStoneMat);
    haydenSphere.position.set(cX, sphereCenterY, cZ);
    haydenSphere.castShadow = true;
    haydenSphere.receiveShadow = true;
    rose.add(haydenSphere);

    // Subtle helical Cosmic Pathway aluminum walkway ring circling the lower hemisphere of the sphere!
    const pathwayRing = new THREE.Mesh(new THREE.TorusGeometry(sphereR + 0.9, 0.42, 8, 36), roseSteelMat);
    pathwayRing.rotation.x = Math.PI * 0.5 + 0.08;
    pathwayRing.position.set(cX, sphereCenterY - 4.4, cZ);
    rose.add(pathwayRing);

    // 3 Iconic Pairs of Angled Structural Steel Tripod Legs suspending the Planetarium Sphere in mid-air!
    for (let i = 0; i < 3; i++) {
      const a0 = (i / 3) * Math.PI * 2 + 0.35;
      const aL = a0 - 0.14;
      const aR = a0 + 0.14;
      const attachX = cX + Math.cos(a0) * (sphereR * 0.94);
      const attachZ = cZ + Math.sin(a0) * (sphereR * 0.94);
      const attachY = sphereCenterY - 2.4;
      const footR = 14.8;
      addRibStrut(
        rose,
        [cX + Math.cos(aL) * footR, 1.0, cZ + Math.sin(aL) * footR],
        [attachX, attachY, attachZ],
        0.58,
        0.58,
        roseSteelMat,
        true
      );
      addRibStrut(
        rose,
        [cX + Math.cos(aR) * footR, 1.0, cZ + Math.sin(aR) * footR],
        [attachX, attachY, attachZ],
        0.58,
        0.58,
        roseSteelMat,
        true
      );
    }

    // 3. ARCHITECTURAL BRUSHED-STEEL SPACE-FRAME EXOSKELETON & ROOF TRUSS CAGE
    const hw = cubeW * 0.5;
    const hd = cubeD * 0.5;
    // 4 heavy corner steel columns
    for (const sx of [-hw, hw]) {
      for (const sz of [-hd, hd]) {
        addBox(rose, 0.72, cubeH + 0.4, 0.72, 1.0, roseSteelMat, cX + sx, cZ + sz);
      }
    }
    // Crisp steel mullion grid across North/South/East/West crystal walls
    const gridN = 6;
    for (let i = 1; i < gridN; i++) {
      const u = -0.5 + i / gridN;
      // Vertical steel fins
      addBox(rose, 0.24, cubeH + 0.2, 0.44, 1.0, roseSteelMat, cX + u * cubeW, cZ - hd, 0, false);
      addBox(rose, 0.24, cubeH + 0.2, 0.44, 1.0, roseSteelMat, cX + u * cubeW, cZ + hd, 0, false);
      addBox(rose, 0.44, cubeH + 0.2, 0.24, 1.0, roseSteelMat, cX - hw, cZ + u * cubeD, 0, false);
      addBox(rose, 0.44, cubeH + 0.2, 0.24, 1.0, roseSteelMat, cX + hw, cZ + u * cubeD, 0, false);
      // Roof skylight truss beams (X and Z directions!)
      addBox(rose, cubeW, 0.65, 0.28, cubeH + 0.65, roseSteelMat, cX, cZ + u * cubeD, 0, false);
      addBox(rose, 0.28, 0.65, cubeD, cubeH + 0.65, roseSteelMat, cX + u * cubeW, cZ, 0, false);
    }
    for (let r = 1; r <= 5; r++) {
      const ry = 1.0 + (r / 6) * cubeH;
      addParapetRim(rose, cubeW + 0.2, cubeD + 0.2, ry, 0.24, 0.26, roseSteelMat, cX, cZ);
    }
    // Crisp brushed-steel roof cornice rim at exact 36.6m top
    addParapetRim(rose, cubeW + 0.6, cubeD + 0.6, cubeH + 1.0, 0.6, 0.65, roseSteelMat, cX, cZ);

    // 4. ULTRA-CLEAR CRYSTAL GLASS CUBE CURTAIN WALLS & SKYLIGHT ROOF (transparent, castShadow=false!)
    //    4 distinct vertical panes + flat roof glass so the suspended white sphere shines crystal clear inside!
    addBox(rose, cubeW - 0.15, cubeH + 0.1, 0.14, 1.05, roseCrystalGlassMat, cX, cZ - hd + 0.08, 0, false);
    addBox(rose, cubeW - 0.15, cubeH + 0.1, 0.14, 1.05, roseCrystalGlassMat, cX, cZ + hd - 0.08, 0, false);
    addBox(rose, 0.14, cubeH + 0.1, cubeD - 0.15, 1.05, roseCrystalGlassMat, cX - hw + 0.08, cZ, 0, false);
    addBox(rose, 0.14, cubeH + 0.1, cubeD - 0.15, 1.05, roseCrystalGlassMat, cX + hw - 0.08, cZ, 0, false);
    addBox(rose, cubeW - 0.2, 0.14, cubeD - 0.2, cubeH + 1.15, roseCrystalGlassMat, cX, cZ, 0, false);

    // 5. CONNECTED SOUTH/WEST/EAST ROSE CENTER & GILDER MUSEUM FILL WINGS (strictly inside DoITT BIN 1090575!)
    // East connector toward CPW North wing (X[+36..+87], Z[-11..+12], h=18.5m)
    addBox(rose, 51.0, 18.5 - skirtBot, 23.0, skirtBot, roseSphereStoneMat, 61.5, 0.8, 0, true, 0xe0d5c6);
    addFoundationApron(rose, 51.0, 23.0, 61.5, 0.8, skirtBot, 0.05);
    // West / SW Museum Gallery Pavilion (Gilder Center / Columbus Ave wing, X[-72..+8], Z[+12..+47], h=22.5m)
    addBox(rose, 78.0, 22.5 - skirtBot, 35.0, skirtBot, roseSphereStoneMat, -32.0, 29.5, 0, true, 0xd8c8b6);
    addFoundationApron(rose, 78.0, 35.0, -32.0, 29.5, skirtBot, 0.05);
    addBox(rose, 26.0, 20.0 - skirtBot, 16.0, skirtBot, roseSphereStoneMat, -2.0, 55.0, 0, true, 0xd4c4b2);
    addFoundationApron(rose, 26.0, 16.0, -2.0, 55.0, skirtBot, 0.05);

    // 81st Street Grand Glass Entrance Portal (North face z = -47.4, slope-grounded!)
    const rosePortal = addGrandRevolvingPortal(rose, cX, cZ - hd, Math.PI, 12.0, 7.6, {
      frameMat: roseSteelMat,
      surroundMat: roseSteelMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.2,
      canopyY: 4.0,
    });
    rosePortal.position.y = entry81Y;
  }

  // =========================================================================
  // 5. LINCOLN CENTER FOR THE PERFORMING ARTS (BINs 1081022, 1081023, 1028831
  //    + Josie Robertson Plaza & Revson Fountain at 40.772359, -73.983537!)
  //    Unified Roman-travertine modernist cultural triad framing Josie
  //    Robertson Plaza: Met Opera's 5 towering arches & crystal chandeliers,
  //    David Geffen Hall, David H. Koch Theater & luminous Revson Fountain!
  //    Draw Calls: 4 DC TOTAL for the ENTIRE plaza complex!
  // =========================================================================
  {
    const moRot = -0.509231;
    const moOrigin = latLonToLocal(40.772853, -73.984718);
    const moBaseY = sampleSidewalk(moOrigin.x, moOrigin.z);
    const lc = placeAt(40.772853, -73.984718, moRot, moBaseY);
    lc.name = "Lincoln_Center_Plaza";
    lc.userData = { heroBin: 1081022, heroName: "Lincoln Center for the Performing Arts" };

    // 4 Museum-Grade Lincoln Center Materials -> 4 DC TOTAL across all 3 halls + Revson Fountain!
    const lcTravertineMat = createWeatheredStoneMaterial({
      color: 0xf2ebe0, // Iconic warm Roman ivory travertine (tinted dark granite for Revson Fountain basin!)
      roughness: 0.76,
      metalness: 0.04,
      weathering: 0.42,
      blockW: 2.2,
      blockH: 0.95,
      vertexColors: true,
      seed: 108.1,
    });
    const lcGlassMat = createImperfectGlassMaterial({
      color: 0x6c8ca8,
      emissive: 0xffd27a,
      roughness: 0.06,
      metalness: 0.60,
      envMapIntensity: 1.72,
      paneW: 2.2,
      paneH: 3.6,
      rollerWave: 0.92,
      iridescence: 0.34,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
      nightEmissives,
      dayBase: 0.08,
      baseIntensity: 1.05,
      seed: 108.2,
    });
    const lcChandelierMat = new THREE.MeshStandardMaterial({
      color: 0xfff2cc,
      emissive: new THREE.Color(0xffca64),
      emissiveIntensity: 0.48,
      roughness: 0.18,
      metalness: 0.35,
      envMapIntensity: 1.35,
      vertexColors: true,
    });
    nightEmissives.push({ mat: lcChandelierMat, dayBase: 0.48, baseIntensity: 2.35 });

    const lcWaterMat = new THREE.MeshStandardMaterial({
      color: 0x3590bc,
      emissive: new THREE.Color(0x6ad4f8),
      emissiveIntensity: 0.10,
      roughness: 0.08,
      metalness: 0.48,
      envMapIntensity: 1.55,
      vertexColors: true,
    });
    nightEmissives.push({ mat: lcWaterMat, dayBase: 0.10, baseIntensity: 1.35 });

    const TRAV_MAIN = 0xf0e9dc;
    const TRAV_WARM = 0xe4dac9;
    const CHAGALL_CRIMSON = 0xa82432;
    const CHAGALL_GOLD = 0xdba038;
    const FOUNTAIN_GRANITE = 0x22262e;

    // --- 5A. METROPOLITAN OPERA HOUSE (BIN 1081022, X[-66..+70.8], Z[-27.9..+33.8], h = 37.7m) ---
    const moMinY = minFootprintGroundY(moOrigin, moBaseY, moRot, -66, 70, -28, 33);
    const moSkirt = Math.min(-3.0, moMinY - 2.4);

    // Main Auditorium & Backstage Volume (X[-65.5..+55.5], Z[-27.2..+23.2], 0.65m clear of North neighbor BIN 1028832!)
    addBox(lc, 121.0, 26.2 - moSkirt, 50.4, moSkirt, lcTravertineMat, -5.0, -2.0, 0, true, TRAV_MAIN);
    addFoundationApron(lc, 120.6, 49.8, -5.0, -2.0, moSkirt, 0.05);
    // Iconic Tall Stage Fly-Tower rising cleanly to EXACT 37.7m! (OSM verified X[-48..-6], Z[-17..+15.5])
    addBox(lc, 42.5, 11.5, 32.5, 26.2, lcTravertineMat, -27.0, -0.8, 0, true, TRAV_WARM);
    addParapetRim(lc, 43.0, 33.0, 36.8, 0.9, 0.8, lcTravertineMat, -27.0, -0.8, TRAV_MAIN);
    // South Rehearsal / Administrative Wing (exact DoITT bump X[-57.6..-7.4], Z[+23.2..+33.4], h = 19.2m)
    addBox(lc, 50.2, 19.2 - moSkirt, 10.2, moSkirt, lcTravertineMat, -32.5, 28.3, 0, true, TRAV_WARM);
    addFoundationApron(lc, 49.8, 9.8, -32.5, 28.3, moSkirt, 0.05);
    // Vertical rhythmic travertine pilaster flutes along North & South Opera facades (flush inside Z >= -27.55!)
    for (let px = -58; px <= 50; px += 9.0) {
      addBox(lc, 1.3, 26.2, 0.55, 0, lcTravertineMat, px, -27.25, 0, false, TRAV_MAIN);
      if (px > -7) addBox(lc, 1.3, 26.2, 0.55, 0, lcTravertineMat, px, 23.35, 0, false, TRAV_MAIN);
    }

    // Compute unified Josie Robertson Plaza elevation FIRST so Met Opera's arch lobby floor & plaza match cleanly!
    const fpInfo = worldToLocalInFrame(moOrigin, moRot, 40.772359, -73.983537);
    let maxPlazaY = -Infinity;
    let minPlazaY = Infinity;
    for (let ix = 0; ix <= 4; ix++) {
      const px = fpInfo.x - 43.0 + (ix / 4) * 82.0;
      for (let iz = 0; iz <= 4; iz++) {
        const pz = fpInfo.z - 25.5 + (iz / 4) * 51.0;
        const gy = sampleLocalGroundY(moOrigin, moBaseY, moRot, px, pz, true);
        if (gy > maxPlazaY) maxPlazaY = gy;
        if (gy < minPlazaY) minPlazaY = gy;
      }
    }
    const plazaTopY = maxPlazaY + 0.34;
    const plazaBotY = Math.min(-2.4, minPlazaY - 2.4);

    // THE WORLD-FAMOUS 5 TOWERING SEMICIRCULAR WHITE-TRAVERTINE ARCHES (facing East +X onto Plaza!)
    // Spans Z[-27.4..+23.4] (50.8m width, 5 equal 10.0m bays at Z = -22, -12, -2, +8, +18!)
    // Grand recessed lobby podium slab flush with plazaTopY connecting main house (X=+55.5) to arch front (X=+70.6)
    const metLobbyFloorY = Math.max(0.9, plazaTopY + 0.04);
    addBox(lc, 15.2, metLobbyFloorY - moSkirt, 50.6, moSkirt, lcTravertineMat, 63.0, -2.0, 0, true, TRAV_WARM);
    addFoundationApron(lc, 15.0, 50.2, 63.0, -2.0, moSkirt, 0.05);
    addBox(lc, 15.4, 3.0, 50.8, 26.5, lcTravertineMat, 63.1, -2.0, 0, true, TRAV_MAIN); // Continuous crown entablature
    addBox(lc, 15.2, 26.5, 1.5, 0.2, lcTravertineMat, 63.0, -26.6, 0, true, TRAV_MAIN); // North end return wall
    addBox(lc, 15.2, 26.5, 1.5, 0.2, lcTravertineMat, 63.0, 22.6, 0, true, TRAV_MAIN);  // South end return wall

    // 6 Towering Sculpted Travertine Arch Piers (X = +68.6, Z = -27, -17, -7, +3, +13, +23)
    const metPierZs = [-27.0, -17.0, -7.0, 3.0, 13.0, 23.0];
    for (const pz of metPierZs) {
      addBox(lc, 4.0, 22.0, 1.55, 0.2, lcTravertineMat, 68.6, pz, 0, true, TRAV_MAIN);
    }
    // 5 Towering Semicircular Travertine Arches (makeSemicircularArchGeo facing East +X!)
    const metArchGeo = makeSemicircularArchGeo(5.1, 4.18, 4.0);
    metArchGeo.rotateY(Math.PI * 0.5);
    const metBayZs = [-22.0, -12.0, -2.0, 8.0, 18.0];
    for (let b = 0; b < metBayZs.length; b++) {
      const bz = metBayZs[b];
      const archMesh = new THREE.Mesh(metArchGeo, lcTravertineMat);
      archMesh.position.set(68.6, 21.8, bz);
      archMesh.userData.tintColor = TRAV_MAIN;
      archMesh.castShadow = true;
      lc.add(archMesh);

      // Spandrel infill cleanly bridging arch extrados to crown entablature
      addBox(lc, 3.8, 1.4, 10.0, 25.5, lcTravertineMat, 68.6, bz, 0, true, TRAV_MAIN);

      // ICONIC LOBMEYR STARBURST CRYSTAL CHANDELIER glowing warmly inside EACH of the 5 arches!
      addCyl(lc, 0.08, 0.08, 6.2, 6, 19.8, lcChandelierMat, 63.2, bz, false, 0xd8b464);
      const chanCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.75, 1), lcChandelierMat);
      chanCore.position.set(63.2, 18.8, bz);
      chanCore.castShadow = false;
      lc.add(chanCore);
      // Sparkling satellite crystal clusters around chandelier
      for (let s = 0; s < 4; s++) {
        const sa = (s / 4) * Math.PI * 2 + b * 0.4;
        const sat = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), lcChandelierMat);
        sat.position.set(63.2 + Math.cos(sa) * 1.9, 17.6, bz + Math.sin(sa) * 1.9);
        sat.castShadow = false;
        lc.add(sat);
      }
    }

    // Multi-Tier Glowing Curved Grand Lobby Promenade Balconies & Iconic Marc Chagall Mural Backdrops!
    for (const by of [6.5, 12.2, 17.8]) {
      addBox(lc, 5.2, 0.75, 48.0, by, lcTravertineMat, 58.6, -2.0, 0, false, TRAV_MAIN);
      addBox(lc, 0.45, 0.45, 47.6, by + 0.65, lcChandelierMat, 61.2, -2.0, 0, false, 0xffd888);
    }
    // Iconic vibrant Chagall Murals ("The Sources of Music" gold & "The Triumph of Music" crimson!) on lobby flanks
    addBox(lc, 0.35, 10.5, 9.2, 7.2, lcTravertineMat, 56.2, -16.5, 0, false, CHAGALL_GOLD);
    addBox(lc, 0.35, 10.5, 9.2, 7.2, lcTravertineMat, 56.2, 12.5, 0, false, CHAGALL_CRIMSON);
    // Warm golden lobby backdrop wall so Met Opera's 5 arches radiate warmly day & night!
    addBox(lc, 0.3, 25.0, 48.4, 0.6, lcChandelierMat, 55.8, -2.0, 0, false, 0xf2c87a);
    // Recessed transparent curved-ribbed lobby glass curtain wall sitting cleanly behind the 5 stone arches!
    addBox(lc, 0.16, 25.6, 48.6, 0.5, lcGlassMat, 66.2, -2.0, 0, false);

    // --- 5B. DAVID GEFFEN HALL (BIN 1081023, North of Plaza, 59.1m x 78.9m, h = 27.4m) ---
    const gfInfo = worldToLocalInFrame(moOrigin, moRot, 40.772826, -73.983019);
    const gfY = sampleSidewalk(gfInfo.wx, gfInfo.wz) - moBaseY;
    const gfGroup = new THREE.Group();
    gfGroup.position.set(gfInfo.x, gfY, gfInfo.z);
    gfGroup.rotation.y = -0.508471 - moRot;
    lc.add(gfGroup);

    // Grounded travertine podium + recessed luminous glass concert hall box (47m x 67m, h = 23.6m)
    addBox(gfGroup, 58.6, 3.0, 78.2, -2.6, lcTravertineMat, 0, 0, 0, true, TRAV_WARM);
    addFoundationApron(gfGroup, 58.6, 78.2, 0, 0, -2.6, 0.05);
    addBox(gfGroup, 47.0, 22.8, 67.0, 0.4, lcTravertineMat, 0, 0, 0, true, TRAV_WARM);
    // Luminous full-height glass lobby facade facing South (+Z) onto Josie Robertson Plaza + interior glow
    addBox(gfGroup, 48.0, 21.6, 67.6, 0.6, lcGlassMat, 0, 0, 0, false);
    addBox(gfGroup, 42.0, 18.0, 0.4, 1.5, lcChandelierMat, 0, 32.8, 0, false, 0xf6d48a);
    // Iconic Roman-Travertine Tapered Perimeter Colonnade (6 bays S/N, 8 bays E/W!)
    for (let i = 0; i <= 6; i++) {
      const px = -27.5 + (i / 6) * 55.0;
      addBox(gfGroup, 1.45, 22.8, 1.85, 0.4, lcTravertineMat, px, 38.2, 0, true, TRAV_MAIN);
      addBox(gfGroup, 1.45, 22.8, 1.85, 0.4, lcTravertineMat, px, -38.2, 0, true, TRAV_MAIN);
    }
    for (let j = 1; j < 8; j++) {
      const pz = -38.2 + (j / 8) * 76.4;
      addBox(gfGroup, 1.85, 22.8, 1.45, 0.4, lcTravertineMat, -28.2, pz, 0, true, TRAV_MAIN);
      addBox(gfGroup, 1.85, 22.8, 1.45, 0.4, lcTravertineMat, 28.2, pz, 0, true, TRAV_MAIN);
    }
    // Bold projecting modernist travertine roof cornice & central acoustic penthouse reaching EXACT 27.4m!
    addBox(gfGroup, 59.0, 2.2, 78.8, 22.2, lcTravertineMat, 0, 0, 0, true, TRAV_MAIN);
    addBox(gfGroup, 39.0, 3.0, 52.0, 24.4, lcTravertineMat, 0, -4.0, 0, true, TRAV_WARM); // -> exact 27.4m!

    // --- 5C. DAVID H. KOCH THEATER (BIN 1028831, South of Plaza, 59.2m x 79.4m, h = 31.7m) ---
    const khInfo = worldToLocalInFrame(moOrigin, moRot, 40.771801, -73.983769);
    const khY = sampleSidewalk(khInfo.wx, khInfo.wz) - moBaseY;
    const khGroup = new THREE.Group();
    khGroup.position.set(khInfo.x, khY, khInfo.z);
    khGroup.rotation.y = -0.506872 - moRot;
    lc.add(khGroup);

    // Podium & main auditorium mass (strictly clear of W 62nd St ROW!)
    addBox(khGroup, 58.6, 3.0, 78.2, -2.6, lcTravertineMat, 0, -0.2, 0, true, TRAV_WARM);
    addFoundationApron(khGroup, 58.4, 78.0, 0, -0.2, -2.6, 0.05);
    addBox(khGroup, 49.0, 23.0, 68.0, 0.4, lcTravertineMat, 0, 2.8, 0, true, TRAV_WARM);
    // Iconic Philip Johnson Travertine Square-Pier Promenade Colonnade facing North (-Z) onto Plaza!
    addBox(khGroup, 49.6, 21.6, 0.35, 0.6, lcGlassMat, 0, -33.2, 0, false);
    addBox(khGroup, 44.0, 18.5, 0.35, 1.5, lcChandelierMat, 0, -32.2, 0, false, 0xf8d688);
    // Elevated Grand Promenade Balcony spanning across the North facade
    addBox(khGroup, 55.0, 1.15, 6.4, 9.6, lcTravertineMat, 0, -36.2, 0, true, TRAV_MAIN);
    // 6 monumental travertine square piers along North plaza front + side colonnade returns
    for (let i = 0; i <= 5; i++) {
      const px = -27.5 + (i / 5) * 55.0;
      addBox(khGroup, 2.0, 23.2, 2.2, 0.4, lcTravertineMat, px, -38.4, 0, true, TRAV_MAIN);
    }
    for (let j = 1; j < 7; j++) {
      const pz = -38.4 + (j / 7) * 76.0;
      addBox(khGroup, 1.65, 23.2, 1.65, 0.4, lcTravertineMat, -28.4, pz, 0, true, TRAV_MAIN);
      addBox(khGroup, 1.65, 23.2, 1.65, 0.4, lcTravertineMat, 28.4, pz, 0, true, TRAV_MAIN);
    }
    // Bold projecting roof cornice + stepped stagehouse fly-tower reaching EXACT 31.7m!
    addBox(khGroup, 58.8, 2.4, 78.4, 22.6, lcTravertineMat, 0, -0.2, 0, true, TRAV_MAIN);
    addBox(khGroup, 41.0, 3.2, 54.0, 25.0, lcTravertineMat, 0, 4.0, 0, true, TRAV_WARM);
    addBox(khGroup, 24.5, 3.5, 18.0, 28.2, lcTravertineMat, 0, 28.0, 0, true, TRAV_WARM); // -> exact 31.7m!

    // --- 5D. JOSIE ROBERTSON PLAZA & REVSON FOUNTAIN (EXACT lat 40.772359, lon -73.983537!) ---
    // Continuous elevated Roman travertine plaza terrace pad (plazaTopY = maxPlazaY + 0.34m -> 0% diagonal z-clipping!)
    addBox(lc, 82.0, plazaTopY - plazaBotY, 51.0, plazaBotY, lcTravertineMat, fpInfo.x - 2.0, fpInfo.z, 0, false, 0xece4d6);
    // Crisp 3-step monumental travertine Columbus Ave entrance stairs descending from plazaTopY on the East edge
    const eastEdgeX = fpInfo.x + 39.0;
    for (let st = 0; st < 3; st++) {
      const stepTop = plazaTopY - (st + 1) * 0.22;
      addBox(
        lc,
        0.58,
        Math.max(0.25, stepTop - plazaBotY),
        48.0,
        plazaBotY,
        lcTravertineMat,
        eastEdgeX + 0.29 + st * 0.56,
        fpInfo.z,
        0,
        false,
        0xe4dccd
      );
    }

    // Crisp circular dark-granite Revson Fountain basin rim seated cleanly ON plazaTopY (outerR=9.4m, innerR=8.4m)
    addCyl(lc, 9.45, 9.65, 1.08, 36, plazaTopY - 0.03, lcTravertineMat, fpInfo.x, fpInfo.z, true, FOUNTAIN_GRANITE);
    addCyl(lc, 9.75, 9.75, 0.18, 36, plazaTopY + 0.94, lcTravertineMat, fpInfo.x, fpInfo.z, false, 0x303640);
    // Luminous cerulean-turquoise circular mirror water surface
    addCyl(lc, 8.55, 8.55, 0.25, 32, plazaTopY + 0.70, lcWaterMat, fpInfo.x, fpInfo.z, false);
    // Sculptural central illuminated bronze-and-granite nozzle pedestal
    addCyl(lc, 1.8, 2.2, 0.85, 16, plazaTopY + 0.73, lcTravertineMat, fpInfo.x, fpInfo.z, false, FOUNTAIN_GRANITE);
    // ICONIC REVSON FOUNTAIN CHOREOGRAPHED LUMINOUS VERTICAL WATER JETS!
    // Central soaring 8.8m vertical geyser plume
    addCyl(lc, 0.22, 0.85, 8.8, 12, plazaTopY + 1.13, lcWaterMat, fpInfo.x, fpInfo.z, false, 0xd8f6ff);
    // Inner concentric ring of 8 luminous 5.2m vertical jets
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addCyl(
        lc,
        0.14,
        0.42,
        5.2,
        8,
        plazaTopY + 0.93,
        lcWaterMat,
        fpInfo.x + Math.cos(a) * 3.1,
        fpInfo.z + Math.sin(a) * 3.1,
        false,
        0xc4efff
      );
    }
    // Outer ring of 16 shimmering 2.4m jets
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      addCyl(
        lc,
        0.10,
        0.26,
        2.4,
        6,
        plazaTopY + 0.88,
        lcWaterMat,
        fpInfo.x + Math.cos(a) * 6.0,
        fpInfo.z + Math.sin(a) * 6.0,
        false,
        0xb4e8ff
      );
    }
  }

  // =========================================================================
  // 6A. CATHEDRAL OF ST. JOHN THE DIVINE (1047 Amsterdam Ave — BIN 1082706,
  //     South Transept BIN 1089329 & Gatehouse BIN 1089652, 53.0m)
  //     Colossal 181m French-Gothic granite & limestone cathedral with
  //     massive twin square West Front towers, 12.2m Great Rose Window,
  //     7 pairs of flying buttresses, patinated copper Guastavino crossing
  //     roof & 7 radiating East Apse chapels anchored into Morningside cliff!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.489097;
    const origin = latLonToLocal(40.80376, -73.96165);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const stj = placeAt(40.80376, -73.96165, rot, baseY);
    stj.name = "Cathedral_of_St_John_the_Divine";
    stj.userData = { heroBin: 1082706, heroName: "Cathedral of St. John the Divine" };

    // CRITICAL SLOPE GROUNDING: Morningside Park drops -6.16m on East Apse (+X = +88)!
    const westGroundY = sampleLocalGroundY(origin, baseY, rot, -91.0, 1.5, true);
    const eastMinY = minFootprintGroundY(origin, baseY, rot, 20.0, 88.0, -35.0, 35.0);
    const westSkirt = Math.min(-2.4, westGroundY - 2.4);
    const eastSkirt = Math.min(-2.4, eastMinY - 2.6);

    const stainedGlassTex = makeCathedralStainedGlassTexture();

    // 3 Museum-Grade Gothic Cathedral Materials -> 3 DC total!
    const stjStoneMat = createWeatheredStoneMaterial({
      color: 0xeae1d0, // Warm weathered Mohegan granite & Indiana limestone (tinted slate on pitched roofs!)
      roughness: 0.82,
      metalness: 0.04,
      weathering: 0.68,
      vertexColors: true,
      seed: 109.1,
    });
    const stjGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stainedGlassTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: stainedGlassTex,
      emissiveIntensity: 0.14,
      roughness: 0.14,
      metalness: 0.44,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: stjGlassMat, dayBase: 0.14, baseIntensity: 1.85 });

    const stjCopperMat = createPatinaMetalMaterial({
      color: 0x5c9c87, // Iconic patinated verdigris-copper Guastavino crossing dome & apse chapels!
      roughness: 0.40,
      metalness: 0.46,
      patina: 0.78,
      patinaColor: 0x4b8f7a,
      envMapIntensity: 1.02,
      vertexColors: true,
      seed: 109.2,
    });

    const GOTH_STONE = 0xe4dac8;
    const GOTH_GRANITE = 0xcfc4b2;
    const GOTH_SLATE = 0x3b444f;
    const GOTH_BRONZE = 0x4a3c2c;

    // 1. MASSIVE WEST FRONT & TWIN SQUARE GOTHIC TOWERS (facing -X onto Amsterdam Ave, X[-91..-72], Z[-27..+31])
    // North Tower (St. Peter: h = 44.5m + pinnacles 49.3m) & South Tower (St. Paul: h = 48.0m + pinnacles 52.8m!)
    for (const [tz, th] of [
      [-16.8, 44.5],
      [20.0, 48.0],
    ]) {
      const tx = -82.0;
      addBox(stj, 17.6, th - westSkirt, 18.2, westSkirt, stjStoneMat, tx, tz, 0, true, GOTH_STONE);
      addFoundationApron(stj, 17.6, 18.2, tx, tz, westSkirt, 0.05);
      // Heavy stepped Gothic corner buttress piers on all 4 tower corners
      for (const ox of [-8.8, 8.8]) {
        for (const oz of [-9.1, 9.1]) {
          addBox(stj, 2.4, th * 0.65 - westSkirt, 2.4, westSkirt, stjStoneMat, tx + ox, tz + oz, 0, true, GOTH_GRANITE);
          addBox(stj, 1.8, th * 0.35 + 1.2, 1.8, th * 0.65, stjStoneMat, tx + ox, tz + oz, 0, true, GOTH_STONE);
          // Corner Gothic pinnacle turret cap
          const pin = new THREE.Mesh(new THREE.ConeGeometry(1.05, 3.6, 8), stjStoneMat);
          pin.position.set(tx + ox, th + 3.0, tz + oz);
          pin.userData.tintColor = GOTH_STONE;
          stj.add(pin);
        }
      }
      // Tall Gothic stained-glass lancet belfry openings on West & outer flanks
      const belfryWin = new THREE.Mesh(makeLancetBoxGeo(0.55, 11.5, 5.4), stjGlassMat);
      belfryWin.position.set(tx - 8.95, 29.0, tz);
      stj.add(belfryWin);
      addParapetRim(stj, 18.2, 18.8, th, 1.8, 1.1, stjStoneMat, tx, tz, GOTH_STONE);
    }

    // Central West Front Portal Facade (flush with West Tower faces at x = -90.8 so all 3 portals sit cleanly proud!),
    // Carved Gable & COLOSSAL 12.2m GREAT ROSE WINDOW (1:1 circular UV!)
    addBox(stj, 16.8, 38.0 - westSkirt, 20.0, westSkirt, stjStoneMat, -82.4, 1.6, 0, true, GOTH_STONE);
    addFoundationApron(stj, 16.8, 20.0, -82.4, 1.6, westSkirt, 0.05);
    const westGable = new THREE.Mesh(makePitchedRoofAlongX(2.4, 20.6, 11.2), stjStoneMat);
    westGable.position.set(-89.8, 37.8, 1.6);
    westGable.userData.tintColor = GOTH_STONE;
    westGable.castShadow = true;
    stj.add(westGable);
    // The Great West Rose Window (12.2m diameter -> r = 6.1m, largest in the USA!)
    const roseDisc = new THREE.Mesh(makeRoseDiscGeo(6.1, 0.7), stjGlassMat);
    roseDisc.rotation.z = Math.PI * 0.5;
    roseDisc.position.set(-90.75, 26.2, 1.6);
    stj.add(roseDisc);
    const roseRing = new THREE.Mesh(new THREE.TorusGeometry(6.35, 0.65, 8, 28), stjStoneMat);
    roseRing.rotation.y = Math.PI * 0.5;
    roseRing.position.set(-90.95, 26.2, 1.6);
    roseRing.userData.tintColor = GOTH_GRANITE;
    stj.add(roseRing);
    // Pointed Gothic stone hood molding framing the Great Rose Window
    const roseHood = makePointedArchGeo(7.0, 8.2, 0.95, 1.4);
    roseHood.rotateY(-Math.PI * 0.5);
    const roseHoodM = new THREE.Mesh(roseHood, stjStoneMat);
    roseHoodM.position.set(-91.0, 26.2, 1.6);
    roseHoodM.userData.tintColor = GOTH_STONE;
    stj.add(roseHoodM);

    // Amsterdam Ave Grand Granite Entrance Steps & Triple Pointed-Arch Gothic Bronze Portals
    // (Centered cleanly under North Tower -16.8, Great Rose Window +1.6, and South Tower +20.0 -> spacing 18.4m, ALL 3 proud at x = -90.85!)
    const stjWestN = sampleLocalGroundY(origin, baseY, rot, -93.0, -21.0, true);
    const stjWestS = sampleLocalGroundY(origin, baseY, rot, -93.0, 24.0, true);
    const stjStepBot = Math.min(westGroundY, stjWestN, stjWestS) - 0.1;
    addClassicalMonumentSteps(stj, -90.85, 1.6, -Math.PI * 0.5, 46.0, 7, 0.48, 0.22, {
      baseY: stjStepBot,
      stoneMat: stjStoneMat,
      stoneTint: GOTH_GRANITE,
      portalMat: stjStoneMat,
      portalTint: GOTH_STONE,
      bronzeMat: stjCopperMat,
      bronzeTint: GOTH_BRONZE,
      landingDepth: 1.35,
      portalZ: 0.0,
      portalCount: 3,
      portalSpacing: 18.4,
      portalWidth: 4.8,
      portalHeight: 6.6,
      archStyle: "pointed",
      doorVisionGlass: false,
    });

    // 2. COLOSSAL HIGH GOTHIC NAVE & 7 PAIRS OF FLYING BUTTRESSES (X[-73.5..+0.5], Z[-20..+23])
    addBox(stj, 74.0, 35.5 - westSkirt, 18.0, westSkirt, stjStoneMat, -36.5, 1.6, 0, true, GOTH_STONE);
    addFoundationApron(stj, 74.0, 42.0, -36.5, 1.6, westSkirt, 0.05);
    // Steep pitched dark-slate high nave roof (35.5m -> 46.8m!)
    const naveRoof = new THREE.Mesh(makePitchedRoofAlongX(75.0, 19.0, 11.3), stjStoneMat);
    naveRoof.position.set(-36.5, 35.5, 1.6);
    naveRoof.userData.tintColor = GOTH_SLATE;
    naveRoof.castShadow = true;
    stj.add(naveRoof);
    addBox(stj, 74.0, 0.8, 0.6, 46.6, stjCopperMat, -36.5, 1.6); // Patinated copper roof ridge cresting

    // North & South Side Aisles with pitched lean-to slate roofs
    for (const side of [-1, 1]) {
      const az = 1.6 + side * 14.5;
      addBox(stj, 73.0, 20.5 - westSkirt, 11.2, westSkirt, stjStoneMat, -36.5, az, 0, true, GOTH_GRANITE);
      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(73.4, 0.7, 12.2), stjStoneMat);
      aisleRoof.position.set(-36.5, 22.8, az);
      aisleRoof.rotation.x = side * 0.34;
      aisleRoof.userData.tintColor = GOTH_SLATE;
      aisleRoof.castShadow = true;
      stj.add(aisleRoof);
    }

    // 7 Pairs of Two-Tier Flying Buttresses, Stepped Outer Piers, Pinnacles & Clerestory Stained Glass!
    const buttressXs = [-66, -56, -46, -36, -26, -16, -6];
    for (let i = 0; i < buttressXs.length; i++) {
      const bx = buttressXs[i];
      for (const side of [-1, 1]) {
        const outerZ = 1.6 + side * 20.8;
        // Massive stepped outer buttress pier & octagonal Gothic spirelet pinnacle
        addBox(stj, 2.2, 24.5 - westSkirt, 3.6, westSkirt, stjStoneMat, bx, outerZ, 0, true, GOTH_GRANITE);
        addBox(stj, 1.7, 6.2, 2.0, 24.5, stjStoneMat, bx, outerZ, 0, true, GOTH_STONE);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(1.15, 5.8, 8), stjStoneMat);
        pin.position.set(bx, 33.4, outerZ);
        pin.userData.tintColor = GOTH_STONE;
        stj.add(pin);
        // Double-tier flying buttress stone arches spanning the aisle up to the high clerestory wall!
        addRibStrut(stj, [bx, 22.0, outerZ - side * 1.0], [bx, 28.5, 1.6 + side * 9.0], 1.1, 1.3, stjStoneMat, true, GOTH_STONE);
        addRibStrut(stj, [bx, 27.6, outerZ - side * 1.0], [bx, 34.0, 1.6 + side * 9.0], 1.0, 1.2, stjStoneMat, true, GOTH_STONE);
      }
      // Tall Gothic stained-glass aisle & clerestory lancets between buttress bays
      if (i < buttressXs.length - 1) {
        const lx = bx + 5.0;
        for (const side of [-1, 1]) {
          const aWin = new THREE.Mesh(makeLancetBoxGeo(4.2, 11.2, 0.55), stjGlassMat);
          aWin.position.set(lx, 11.8, 1.6 + side * 20.2);
          stj.add(aWin);
          const cWin = new THREE.Mesh(makeLancetBoxGeo(4.2, 7.6, 0.55), stjGlassMat);
          cWin.position.set(lx, 30.2, 1.6 + side * 9.15);
          stj.add(cWin);
        }
      }
    }

    // 3. MONUMENTAL GREAT CROSSING & PATINATED VERDIGRIS-COPPER GUASTAVINO CROSSING ROOF (EXACT 53.0m!)
    addBox(stj, 33.0, 39.2 - eastSkirt, 37.0, eastSkirt, stjStoneMat, 16.5, 1.6, 0, true, GOTH_GRANITE);
    addFoundationApron(stj, 33.0, 37.0, 16.5, 1.6, eastSkirt, 0.05);
    // Iconic low pyramidal/domed patinated green-copper Guastavino crossing roof rising to EXACT 53.0m!
    const crossBase = new THREE.Mesh(makeMansardRoofGeo(33.4, 37.4, 24.0, 26.0, 6.2), stjCopperMat);
    crossBase.position.set(16.5, 39.0, 1.6);
    crossBase.castShadow = true;
    stj.add(crossBase);
    const crossDome = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 14.2, 6.6, 8), stjCopperMat);
    crossDome.position.set(16.5, 45.2 + 3.3, 1.6);
    crossDome.castShadow = true;
    stj.add(crossDome);
    addCyl(stj, 0.22, 1.8, 1.2, 8, 51.8, stjCopperMat, 16.5, 1.6); // -> exact 53.0m!

    // 4. NORTH TRANSEPT (Z[-42..-17]) & SOUTH TRANSEPT / BAPTISTRY (BIN 1089329, Z[+23..+55])
    addBox(stj, 32.0, 31.5 - eastSkirt, 24.0, eastSkirt, stjStoneMat, 15.0, -29.0, 0, true, GOTH_STONE);
    addFoundationApron(stj, 32.0, 24.0, 15.0, -29.0, eastSkirt, 0.05);
    const nTransRoof = new THREE.Mesh(makePitchedRoofAlongZ(30.0, 24.6, 7.6), stjStoneMat);
    nTransRoof.position.set(15.0, 31.5, -29.0);
    nTransRoof.userData.tintColor = GOTH_SLATE;
    stj.add(nTransRoof);

    // Connected South Transept & Prominent Octagonal Gothic Baptistry (BIN 1089329, exact verified coords)
    const stInfo = worldToLocalInFrame(origin, rot, 40.803392, -73.961819);
    const stCx = stInfo.x - 1.5;
    const stCz = stInfo.z - 2.0;
    // Gothic South Transept Hall with pitched dark-slate roof, corner buttresses & stained-glass lancets
    addBox(stj, 24.0, 14.2 - eastSkirt, 25.0, eastSkirt, stjStoneMat, stCx - 5.2, stCz, 0, true, GOTH_GRANITE);
    addFoundationApron(stj, 24.0, 25.0, stCx - 5.2, stCz, eastSkirt, 0.05);
    const sTransRoof = new THREE.Mesh(makePitchedRoofAlongZ(24.6, 25.4, 6.2), stjStoneMat);
    sTransRoof.position.set(stCx - 5.2, 14.2, stCz);
    sTransRoof.userData.tintColor = GOTH_SLATE;
    sTransRoof.castShadow = true;
    stj.add(sTransRoof);
    // Gothic stepped buttresses, pinnacles & stained-glass lancets along West & South Transept walls
    for (const wz of [stCz - 8.5, stCz, stCz + 8.5]) {
      addBox(stj, 2.2, 15.6 - eastSkirt, 1.8, eastSkirt, stjStoneMat, stCx - 17.5, wz, 0, true, GOTH_STONE);
      const sPin = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.6, 8), stjStoneMat);
      sPin.position.set(stCx - 17.5, 17.4, wz);
      sPin.userData.tintColor = GOTH_STONE;
      stj.add(sPin);
    }
    for (const wz of [stCz - 4.25, stCz + 4.25]) {
      const sWin = new THREE.Mesh(makeLancetBoxGeo(0.55, 8.2, 3.4), stjGlassMat);
      sWin.position.set(stCx - 17.35, 7.6, wz);
      stj.add(sWin);
    }
    for (const wx of [stCx - 10.5, stCx - 0.5]) {
      const sfWin = new THREE.Mesh(makeLancetBoxGeo(3.4, 8.2, 0.55), stjGlassMat);
      sfWin.position.set(wx, 7.6, stCz + 12.65);
      stj.add(sfWin);
    }
    // Prominent Sculpted Octagonal Gothic Baptistry rising cleanly ABOVE the South Transept (y = 21.8m + spire 29.0m!)
    const bapX = stInfo.x + 8.6;
    const bapZ = stInfo.z - 1.2;
    addFoundationCylApron(stj, 8.2, 8.2, 8, bapX, bapZ, eastSkirt, 0.05);
    addCyl(stj, 7.6, 8.0, 21.8 - eastSkirt, 8, eastSkirt, stjStoneMat, bapX, bapZ, true, GOTH_STONE);
    addCyl(stj, 8.15, 7.85, 0.85, 8, 21.3, stjStoneMat, bapX, bapZ, true, GOTH_GRANITE);
    // 8 octagonal Gothic corner buttresses, spirelets & stained-glass baptistry lancets!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const bx = bapX + Math.cos(a) * 7.85;
      const bz = bapZ + Math.sin(a) * 7.85;
      addBox(stj, 1.35, 22.4 - eastSkirt, 1.35, eastSkirt, stjStoneMat, bx, bz, -a, true, GOTH_GRANITE);
      const bpPin = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.2, 8), stjStoneMat);
      bpPin.position.set(bx, 24.0, bz);
      bpPin.userData.tintColor = GOTH_STONE;
      stj.add(bpPin);
      const fa = (i / 8) * Math.PI * 2;
      const bWin = new THREE.Mesh(makeLancetBoxGeo(0.5, 7.4, 2.4), stjGlassMat);
      bWin.position.set(bapX + Math.cos(fa) * 7.45, 13.8, bapZ + Math.sin(fa) * 7.45);
      bWin.rotation.y = -fa;
      stj.add(bWin);
    }
    const bapRoof = new THREE.Mesh(new THREE.ConeGeometry(8.1, 7.2, 8), stjCopperMat);
    bapRoof.position.set(bapX, 22.1 + 3.6, bapZ);
    bapRoof.castShadow = true;
    stj.add(bapRoof);
    addCyl(stj, 0.10, 0.35, 2.0, 8, 29.2, stjCopperMat, bapX, bapZ);

    // 5. GREAT CHOIR & 7 RADIATING APSE CHAPELS (East Chevet anchored deep into Morningside slope!)
    addBox(stj, 32.0, 34.0 - eastSkirt, 36.0, eastSkirt, stjStoneMat, 48.0, 2.0, 0, true, GOTH_STONE);
    addFoundationApron(stj, 32.0, 36.0, 48.0, 2.0, eastSkirt, 0.05);
    // Trimmed dark-slate choir gable roof (lenX=28.0 at x=46.5 -> xMax=60.5, ridge 42.6m) meeting apse cone cleanly!
    const choirRoof = new THREE.Mesh(makePitchedRoofAlongX(28.0, 22.0, 8.6), stjStoneMat);
    choirRoof.position.set(46.5, 34.0, 2.0);
    choirRoof.userData.tintColor = GOTH_SLATE;
    choirRoof.castShadow = true;
    stj.add(choirRoof);

    // Semicircular High Apse drum (cx = +63.0, cz = +2.0, r = 17.5m, anchored down to eastSkirt!)
    addCyl(stj, 17.5, 18.0, 33.5 - eastSkirt, 18, eastSkirt, stjStoneMat, 63.0, 2.0, true, GOTH_STONE);
    addFoundationCylApron(stj, 18.2, 18.2, 18, 63.0, 2.0, eastSkirt, 0.05);
    const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(17.8, 9.6, 18), stjCopperMat);
    apseRoof.position.set(63.0, 33.5 + 4.8, 2.0);
    apseRoof.castShadow = true;
    stj.add(apseRoof);

    // 7 Radiating Polygonal Apse Chapels of the Tongues ringing the East Chevet (strictly inside X <= +88, Z[-26..+32]!)
    for (let k = -3; k <= 3; k++) {
      const a = (k / 3.4) * (Math.PI * 0.48); // -80° to +80° around East +X
      const chX = 63.5 + Math.cos(a) * 19.2;
      const chZ = 2.0 + Math.sin(a) * 19.2;
      addCyl(stj, 5.2, 5.5, 19.5 - eastSkirt, 8, eastSkirt, stjStoneMat, chX, chZ, true, GOTH_GRANITE);
      const chCone = new THREE.Mesh(new THREE.ConeGeometry(5.6, 6.2, 8), stjCopperMat);
      chCone.position.set(chX, 19.5 + 3.1, chZ);
      stj.add(chCone);
    }
  }

  // =========================================================================
  // 6B. COLUMBIA UNIVERSITY LOW MEMORIAL LIBRARY (535 W 116th St — BIN 1084472)
  //     McKim, Mead & White's iconic Greek-cross neoclassical Indiana
  //     limestone palace topped by a monumental low stepped copper-and-
  //     limestone dome, 10-column Ionic portico, Alma Mater bronze statue
  //     & broad cascading South Lawn marble steps (slope-aware)!
  //     Draw Calls: 3 DC
  // =========================================================================
  {
    const rot = -0.50447;
    const origin = latLonToLocal(40.808231, -73.961837);
    const baseY = sampleSidewalk(origin.x, origin.z);
    const low = placeAt(40.808231, -73.961837, rot, baseY);
    low.name = "Columbia_Low_Memorial_Library";
    low.userData = { heroBin: 1084472, heroName: "Columbia University Low Memorial Library" };

    const minGround = minFootprintGroundY(origin, baseY, rot, -30, 30, -30, 44);
    const skirtBot = Math.min(-2.4, minGround - 2.4);

    // Sample exact South Lawn slope across the broad cascading steps (Z = +30..+44)
    const lawnMid = sampleLocalGroundY(origin, baseY, rot, 0.0, 44.0, true);
    const lawnW = sampleLocalGroundY(origin, baseY, rot, -19.0, 44.0, true);
    const lawnE = sampleLocalGroundY(origin, baseY, rot, 19.0, 44.0, true);
    const lawnBotY = Math.min(lawnMid, lawnW, lawnE) - 0.08;
    const porticoFloorY = Math.max(3.6, lawnMid + 4.1);

    // 3 Museum-Grade Neoclassical Materials -> 3 DC total!
    const lowStoneMat = createWeatheredStoneMaterial({
      color: 0xf1eadc, // Luminous Indiana limestone (tinted pale pink-granite for Low Plaza steps!)
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.48,
      vertexColors: true,
      seed: 110.1,
    });
    const lowCopperMat = createPatinaMetalMaterial({
      color: 0x628c7d, // Weathered copper-and-bronze dome cap, doors & Alma Mater statue!
      roughness: 0.38,
      metalness: 0.50,
      patina: 0.58,
      patinaColor: 0x4e8a78,
      envMapIntensity: 1.08,
      vertexColors: true,
      seed: 110.2,
    });
    const lowGlassMat = createImperfectGlassMaterial({
      color: 0x7ca4c4,
      emissive: 0xffe09c,
      roughness: 0.09,
      metalness: 0.54,
      envMapIntensity: 1.58,
      paneW: 2.0,
      paneH: 2.8,
      rollerWave: 0.85,
      iridescence: 0.28,
      nightEmissives,
      baseIntensity: 1.40,
      seed: 110.3,
    });

    const LIMESTONE_WARM = 0xebe3d3;
    const STEP_GRANITE = 0xdad0c2;
    const BRONZE_DOOR = 0x4c3c28;
    const ALMA_GOLD = 0xb89448;

    // 1. EXACT GREEK-CROSS NEOCLASSICAL LIMESTONE PALACE (verified DoITT footprint X[-29.8..+29.9], Z[-30.3..+30.6]!)
    const greekCrossPts = [
      [-17.2, -30.0],
      [17.2, -30.0],
      [17.2, -21.2],
      [21.2, -17.2],
      [29.6, -17.2],
      [29.6, 17.2],
      [21.2, 17.2],
      [17.2, 21.2],
      [17.2, 25.0],
      [-17.2, 25.0],
      [-17.2, 21.2],
      [-21.2, 17.2],
      [-29.6, 17.2],
      [-29.6, -17.2],
      [-21.2, -17.2],
      [-17.2, -21.2],
    ];
    addPolyExtrude(low, greekCrossPts, skirtBot, 21.2 - skirtBot, lowStoneMat, true);
    addFoundationShapeApron(low, greekCrossPts, 0.24, 0, 0, skirtBot, 0.05);

    // Raised podium extending cleanly under the South 10-column Ionic portico (Z[+24.5..+30.5])
    addBox(low, 34.4, porticoFloorY - skirtBot, 6.2, skirtBot, lowStoneMat, 0, 27.6, 0, true, LIMESTONE_WARM);
    addFoundationApron(low, 34.4, 6.2, 0, 27.6, skirtBot, 0.05);

    // Continuous Classical Dentil Cornice & Attic Parapet tracing the Greek Cross (y = 20.4 -> 22.8m)
    addBox(low, 60.4, 1.45, 35.6, 20.2, lowStoneMat, 0, 0, 0, true, 0xf2ece0);
    addBox(low, 35.6, 1.45, 61.4, 20.2, lowStoneMat, 0, 0.2, 0, true, 0xf2ece0);
    addParapetRim(low, 59.4, 34.6, 21.65, 1.35, 1.0, lowStoneMat, 0, 0);
    addParapetRim(low, 34.6, 60.4, 21.65, 1.35, 1.0, lowStoneMat, 0, 0.2);

    // Sculpted Classical Pediments on East, West, North & South Greek-Cross Arms
    const armPedN = new THREE.Mesh(makePitchedRoofAlongZ(34.6, 3.2, 3.8), lowStoneMat);
    armPedN.position.set(0, 21.6, -28.6);
    low.add(armPedN);
    const armPedS = new THREE.Mesh(makePitchedRoofAlongZ(34.6, 3.6, 3.8), lowStoneMat);
    armPedS.position.set(0, 21.6, 28.8);
    low.add(armPedS);
    for (const side of [-1, 1]) {
      const armPedEW = new THREE.Mesh(makePitchedRoofAlongX(3.2, 34.6, 3.8), lowStoneMat);
      armPedEW.position.set(side * 28.2, 21.6, 0);
      low.add(armPedEW);
      // Recessed classical colonnade windows along East & West arms
      addBox(low, 0.45, 10.6, 20.0, 7.6, lowGlassMat, side * 29.7, 0, 0, false);
      for (const cz of [-7.2, -2.4, 2.4, 7.2]) {
        addCyl(low, 0.56, 0.64, 11.4, 10, 7.2, lowStoneMat, side * 29.9, cz);
      }
    }

    // 2. ICONIC 10-COLUMN FLUTED IONIC PORTICO facing South (+Z) onto Low Plaza & South Lawn!
    const colShaftH = Math.max(10.5, 18.8 - porticoFloorY);
    for (let i = 0; i < 10; i++) {
      const cx = -13.5 + i * 3.0;
      addBox(low, 1.75, 0.72, 1.75, porticoFloorY, lowStoneMat, cx, 29.5);
      addCyl(low, 0.60, 0.70, colShaftH, 14, porticoFloorY + 0.72, lowStoneMat, cx, 29.5);
      // Ionic volute scroll capital
      addBox(low, 1.85, 0.78, 1.65, porticoFloorY + 0.72 + colShaftH, lowStoneMat, cx, 29.5);
    }
    // Flanking heavy classical corner anta piers framing the Ionic colonnade
    for (const sx of [-16.3, 16.3]) {
      addBox(low, 2.0, 16.5, 4.6, porticoFloorY, lowStoneMat, sx, 27.6);
    }
    // Deep inscribed classical entablature lintel above the 10 Ionic columns
    addBox(low, 35.6, 2.4, 6.8, 19.2, lowStoneMat, 0, 27.6, 0, true, 0xf2ece0);

    // 3. MONUMENTAL SQUARE ATTIC, DIOCLETIAN WINDOWS & LOW STEPPED COPPER-AND-LIMESTONE DOME (22.8m -> 41.5m!)
    // Raised square Pantheon-inspired base cube (32.8m x 32.8m, 22.8m -> 28.4m)
    addBox(low, 32.8, 5.8, 32.8, 22.6, lowStoneMat, 0, 0, 0, true, LIMESTONE_WARM);
    addParapetRim(low, 33.4, 33.4, 28.2, 0.9, 0.85, lowStoneMat, 0, 0);
    // 4 Giant Semicircular Diocletian Clerestory Windows on all 4 faces of the upper attic cube!
    const diocGeo = makeSemicircularArchGeo(6.4, 0, 0.55);
    const diocRim = makeSemicircularArchGeo(7.1, 6.3, 0.9);
    for (const [dx, dz, ry] of [
      [0, 16.5, 0],
      [0, -16.5, Math.PI],
      [16.5, 0, Math.PI * 0.5],
      [-16.5, 0, -Math.PI * 0.5],
    ]) {
      const dg = new THREE.Mesh(diocGeo, lowGlassMat);
      dg.position.set(dx, 22.9, dz);
      dg.rotation.y = ry;
      low.add(dg);
      const dr = new THREE.Mesh(diocRim, lowStoneMat);
      dr.position.set(dx, 22.9, dz);
      dr.rotation.y = ry;
      low.add(dr);
    }

    // Cylindrical Classical Limestone Drum (28.4m -> 31.6m)
    addCyl(low, 15.0, 15.3, 3.2, 32, 28.4, lowStoneMat, 0, 0, true, LIMESTONE_WARM);
    addCyl(low, 15.4, 15.4, 0.55, 32, 31.3, lowStoneMat, 0, 0);

    // ICONIC LOW STEPPED PANTHEON-STYLE COPPER-AND-LIMESTONE DOME (31.8m -> 41.5m EXACT!)
    // 5 crisp concentric stepped limestone & weathered copper saucer rings
    const stepRings = [
      [14.8, 31.8, 0.65, lowStoneMat, LIMESTONE_WARM],
      [14.0, 32.45, 0.62, lowStoneMat, 0xe4dccb],
      [13.2, 33.05, 0.58, lowStoneMat, 0xddd4c2],
      [12.4, 33.6, 0.55, lowCopperMat, null],
      [11.6, 34.1, 0.52, lowCopperMat, null],
    ];
    for (const [r, y, h, mat, tint] of stepRings) {
      addCyl(low, r - 0.15, r, h, 32, y, mat, 0, 0, true, tint);
    }
    // Smooth low-profile hemispherical patinated copper-and-limestone dome (34.2m -> 40.4m!)
    const mainDome = new THREE.Mesh(
      new THREE.SphereGeometry(11.4, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
      lowCopperMat
    );
    mainDome.scale.set(1.0, 0.54, 1.0);
    mainDome.position.set(0, 34.2, 0);
    mainDome.castShadow = true;
    low.add(mainDome);
    // Crown oculus ring & skylight glass lantern reaching EXACT 41.5m!
    addCyl(low, 2.8, 3.3, 0.75, 20, 40.15, lowStoneMat, 0, 0);
    addCyl(low, 2.35, 2.55, 0.60, 16, 40.90, lowGlassMat, 0, 0, false); // 40.90 + 0.60 = EXACT 41.5m!

    // 4. BROAD CASCADING SOUTH LAWN MARBLE/GRANITE STEPS & ALMA MATER BRONZE SCULPTURE (slope-aware!)
    const upperMidY = (porticoFloorY + lawnBotY) * 0.52;
    const upperNum = Math.max(8, Math.round((porticoFloorY - upperMidY) / 0.21));
    const upperRise = (porticoFloorY - upperMidY) / upperNum;

    // Upper monumental flight descending from Ionic portico to the Alma Mater Terrace Landing
    addClassicalMonumentSteps(low, 0.0, 30.6, 0.0, 34.0, upperNum, 0.44, upperRise, {
      baseY: upperMidY,
      stoneMat: lowStoneMat,
      stoneTint: STEP_GRANITE,
      portalMat: lowStoneMat,
      bronzeMat: lowCopperMat,
      bronzeTint: BRONZE_DOOR,
      cheekWidth: 1.5,
      landingDepth: 1.0,
      portalZ: -5.6,
      portalCount: 3,
      portalSpacing: 7.2,
      portalWidth: 3.8,
      portalHeight: 5.2,
      archStyle: "classical",
    });

    // Intermediate Low Plaza Terrace Landing + Iconic Seated Gilded-Bronze "Alma Mater" Statue!
    const landingZ0 = 30.6 + 1.0 + upperNum * 0.44;
    const landingLen = 4.6;
    addBox(low, 40.0, upperMidY - skirtBot, landingLen + 0.4, skirtBot, lowStoneMat, 0, landingZ0 + landingLen * 0.5, 0, true, STEP_GRANITE);
    // Classical limestone pedestal & seated bronze Alma Mater sculpture centered on the steps!
    const almaZ = landingZ0 + landingLen * 0.48;
    addBox(low, 2.5, 1.8, 2.5, upperMidY, lowStoneMat, 0, almaZ, 0, true, LIMESTONE_WARM);
    addBox(low, 2.8, 0.28, 2.8, upperMidY + 1.75, lowStoneMat, 0, almaZ, 0, false);
    // Stylized seated Alma Mater bronze throne & crowned figure
    addBox(low, 1.45, 1.35, 1.2, upperMidY + 2.02, lowCopperMat, 0, almaZ - 0.15, 0, true, ALMA_GOLD);
    addCyl(low, 0.36, 0.55, 1.55, 10, upperMidY + 2.35, lowCopperMat, 0, almaZ + 0.1, true, ALMA_GOLD);
    const almaHead = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), lowCopperMat);
    almaHead.position.set(0, upperMidY + 4.1, almaZ + 0.1);
    almaHead.userData.tintColor = ALMA_GOLD;
    low.add(almaHead);

    // Lower cascading South Lawn flight descending seamlessly to exact sampled South Lawn ground!
    const lowerNum = Math.max(8, Math.round((upperMidY - lawnBotY) / 0.21));
    const lowerRise = (upperMidY - lawnBotY) / lowerNum;
    addClassicalMonumentSteps(low, 0.0, landingZ0 + landingLen, 0.0, 38.0, lowerNum, 0.46, lowerRise, {
      baseY: lawnBotY,
      stoneMat: lowStoneMat,
      stoneTint: STEP_GRANITE,
      bronzeMat: lowCopperMat,
      bronzeTint: BRONZE_DOOR,
      cheekWidth: 1.55,
      cheekMinHeightPos: Math.max(1.25, lawnE - lawnBotY + 1.0),
      cheekMinHeightNeg: Math.max(1.25, lawnW - lawnBotY + 1.0),
      sidewalkYAtLocalX: (rx) => sampleLocalGroundY(origin, baseY, rot, rx, landingZ0 + landingLen + lowerNum * 0.46, true) - lawnBotY,
      landingDepth: 0.4,
      skipPortals: true,
    });
  }
}
