import * as THREE from "three";

// ============================================================================
// DISTRICT 9 — BILLIONAIRES' ROW, CENTRAL PARK SOUTH & COLUMBUS CIRCLE
// 6 World-Famous 1:1 Pure-Code Architectural Landmarks (7 Verified BINs):
//   1. One57 (157 W 57th St, BIN 1088565, 306.0m)
//   2. 53W53 / MoMA Expansion Tower (53 W 53rd St, BIN 1090777, 320.0m)
//   3. 220 Central Park South (220 CPS, BIN 1090184, 290.2m)
//   4. Deutsche Bank Center / Time Warner Center (10 Columbus Circle, BIN 1026318, 228.6m)
//   5. The Plaza Hotel (768 Fifth Ave & CPS, BIN 1035253, 85.0m)
//   6. CitySpire Center (150 W 56th St, BIN 1076177, 248.1m) &
//      Carnegie Hall Tower (152 W 57th St, BIN 1084455, 230.7m)
// ============================================================================

// --- Headless-Safe Canvas Helpers for Bespoke District-9 Facade Signatures ---

function createLocalCanvas(w, h) {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (ctx) return { canvas, ctx };
  }
  return null;
}

function makeFallbackDataTex(colorSpace = THREE.SRGBColorSpace, rgba = [200, 210, 220, 255]) {
  const data = new Uint8Array(16);
  for (let i = 0; i < 4; i++) {
    data[i * 4 + 0] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bespoke One57 Cascading Pixelated Blue-and-Silver Waterfall Glass Texture
 * (Christian de Portzamparc's unmistakable vertical multi-tone cobalt/sapphire/silver/pearl mosaic!).
 */
function makeOne57WaterfallTexture({ isEmissive = false } = {}) {
  const c2d = createLocalCanvas(512, 1024);
  if (!c2d) {
    return makeFallbackDataTex(
      THREE.SRGBColorSpace,
      isEmissive ? [0, 0, 0, 255] : [132, 174, 216, 255]
    );
  }
  const { canvas: c, ctx } = c2d;
  ctx.fillStyle = isEmissive ? "#000000" : "#1c334d";
  ctx.fillRect(0, 0, c.width, c.height);

  const cols = 12;
  const rows = 24;
  const cw = c.width / cols;
  const ch = c.height / rows;

  // Signature Portzamparc vertical waterfall column palette (alternating cobalt, glacier-silver, sapphire, pearl)
  const colPalette = [
    ["#1d4575", "#112b4d"], // deep cobalt
    ["#7ea8cc", "#4b7599"], // cool silver-blue
    ["#2b629c", "#183c66"], // vivid sapphire
    ["#bdd4e6", "#7a9cb8"], // pearl-silver glass
    ["#183a66", "#0e2442"], // midnight blue
    ["#5789b5", "#325b82"], // azure glass
    ["#d0e0ec", "#8baac2"], // frosted silver-white
    ["#235287", "#14345c"], // royal cobalt
    ["#8fb4d4", "#567fa3"], // sky silver
    ["#1f4b7e", "#122e52"], // indigo-cobalt
    ["#b2cbe0", "#6f93b2"], // mist silver
    ["#336ba6", "#1d436e"], // ocean sapphire
  ];

  let seed = 57157 >>> 0;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Vertical pixelated run-length streaks so color shifts cascade in crisp 2–5 story pixel clusters!
  const colShift = new Int32Array(cols);
  for (let x = 0; x < cols; x++) colShift[x] = x;

  for (let r = 0; r < rows; r++) {
    const floorOn = rnd() > 0.24;
    const floorWarm = rnd();
    for (let x = 0; x < cols; x++) {
      if (rnd() > 0.68) colShift[x] = Math.floor(rnd() * colPalette.length);
      const palIdx = colShift[x];
      const litRoll = rnd();
      const litTone = rnd();
      const repairRoll = rnd();
      const skyRoll = rnd();

      const px = x * cw;
      const py = r * ch;

      if (isEmissive) {
        if (floorOn && litRoll > 0.46) {
          const padX = cw * 0.08;
          const padY = ch * 0.14;
          const g = ctx.createLinearGradient(px, py + padY, px, py + ch - padY);
          const topC = litTone > 0.30 ? (floorWarm > 0.35 ? "#ffdf9e" : "#fff1cf") : "#c8e6ff";
          const botC = litTone > 0.30 ? "#d99f52" : "#7ab6e8";
          g.addColorStop(0, topC);
          g.addColorStop(1, botC);
          ctx.fillStyle = g;
          ctx.fillRect(px + padX, py + padY, cw - padX * 2, ch - padY * 2);
          // Crisp dark mullion cross
          ctx.fillStyle = "#060a10";
          ctx.fillRect(px + cw * 0.48, py, 2.0, ch);
        }
      } else {
        const [topHex, botHex] = colPalette[palIdx];
        const g = ctx.createLinearGradient(px, py, px, py + ch);
        g.addColorStop(0.0, topHex);
        g.addColorStop(0.52, topHex);
        g.addColorStop(1.0, botHex);
        ctx.fillStyle = g;
        ctx.fillRect(px + 1.5, py + 1.5, cw - 3.0, ch - 3.0);

        // Sky reflection shimmer on upper sash
        ctx.fillStyle = `rgba(218,238,255,${(0.14 + skyRoll * 0.14).toFixed(2)})`;
        ctx.fillRect(px + 2.0, py + 2.0, cw - 4.0, ch * 0.34);

        // Subtle ~2.5% replacement low-E pane contrast
        if (repairRoll > 0.975) {
          ctx.fillStyle = "rgba(165,222,245,0.22)";
          ctx.fillRect(px + 2.0, py + 2.0, cw - 4.0, ch - 4.0);
        }

        // Crisp dark structural silicone joints & metallic silver floor spandrel ribbon
        ctx.fillStyle = "rgba(14,22,34,0.82)";
        ctx.fillRect(px, py, 2.0, ch);
        ctx.fillStyle = "rgba(214,228,242,0.52)";
        ctx.fillRect(px, py, cw, Math.max(3.2, ch * 0.11));
        ctx.fillStyle = "rgba(16,24,36,0.58)";
        ctx.fillRect(px, py + Math.max(3.2, ch * 0.11), cw, 1.8);
      }
    }
  }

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
 * Bespoke Carnegie Hall Tower Horizontally-Striped Warm Orange-Terracotta & Cream Brick Texture
 * (César Pelli's iconic 1991 polychrome homage to neighboring Carnegie Hall!).
 */
function makeCarnegieStripedBrickTexture({ isEmissive = false } = {}) {
  const c2d = createLocalCanvas(512, 1024);
  if (!c2d) {
    return makeFallbackDataTex(
      THREE.SRGBColorSpace,
      isEmissive ? [0, 0, 0, 255] : [206, 128, 86, 255]
    );
  }
  const { canvas: c, ctx } = c2d;
  ctx.fillStyle = isEmissive ? "#000000" : "#c8784e";
  ctx.fillRect(0, 0, c.width, c.height);

  const cols = 8;
  const rows = 16;
  const cw = c.width / cols;
  const ch = c.height / rows;

  let seed = 15257 >>> 0;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (!isEmissive) {
    for (let r = 0; r < rows; r++) {
      const y0 = r * ch;
      // Alternating iconic horizontal polychrome striping:
      // warm burnt-orange Roman brick body + creamy buff limestone belt + deep olive-slate accent line!
      const isMajorCreamBand = r % 4 === 0;
      ctx.fillStyle = isMajorCreamBand ? "#d48a5c" : "#c97448";
      ctx.fillRect(0, y0, c.width, ch);

      // Subtle brick course variation
      for (let bc = 0; bc < 6; bc++) {
        const by = y0 + (bc / 6) * ch;
        const delta = (rnd() - 0.5) * 14;
        ctx.fillStyle =
          delta > 0
            ? `rgba(255,224,190,${(delta / 255).toFixed(3)})`
            : `rgba(60,24,12,${(-delta / 255).toFixed(3)})`;
        ctx.fillRect(0, by, c.width, ch / 6);
        ctx.fillStyle = "rgba(70,38,24,0.14)";
        ctx.fillRect(0, by, c.width, 1.0);
      }

      // Crisp cream-buff precast limestone horizontal stripe at floor spandrel
      const creamH = isMajorCreamBand ? ch * 0.24 : ch * 0.14;
      ctx.fillStyle = "#eadcc4";
      ctx.fillRect(0, y0, c.width, creamH);
      ctx.fillStyle = "rgba(255,252,244,0.38)";
      ctx.fillRect(0, y0, c.width, 2.2);
      // Signature César Pelli dark olive-green glazed terracotta accent pinstripe!
      ctx.fillStyle = "#3c5448";
      ctx.fillRect(0, y0 + creamH, c.width, isMajorCreamBand ? 4.2 : 2.6);
    }
  }

  for (let r = 0; r < rows; r++) {
    const floorOn = rnd() > 0.22;
    const floorWarm = rnd();
    for (let x = 0; x < cols; x++) {
      const litRoll = rnd();
      const litTone = rnd();
      const skyRoll = rnd();
      const px = x * cw + cw * 0.20;
      const py = r * ch + ch * 0.30;
      const w = cw * 0.60;
      const h = ch * 0.54;

      if (isEmissive) {
        if (floorOn && litRoll > 0.44) {
          const g = ctx.createLinearGradient(px, py, px, py + h);
          g.addColorStop(0, litTone > 0.25 ? (floorWarm > 0.3 ? "#ffe19e" : "#fff1cc") : "#cfe6ff");
          g.addColorStop(1, litTone > 0.25 ? "#df9f50" : "#8ec0e8");
          ctx.fillStyle = g;
          ctx.fillRect(px + 1.5, py + 1.5, w - 3.0, h - 3.0);
          ctx.fillStyle = "#080c12";
          ctx.fillRect(px + w * 0.48, py, 2.0, h);
          ctx.fillRect(px, py + h * 0.48, w, 2.0);
        }
      } else {
        // Deep recessed punch-window reveal
        ctx.fillStyle = "rgba(24,18,14,0.52)";
        ctx.fillRect(px - 2.5, py - 2.5, w + 5.0, h + 3.5);
        const g = ctx.createLinearGradient(px, py, px, py + h);
        g.addColorStop(0.0, `rgba(176,208,232,${(0.26 + skyRoll * 0.14).toFixed(2)})`);
        g.addColorStop(0.4, "#293e4e");
        g.addColorStop(1.0, "#16222e");
        ctx.fillStyle = "#16222e";
        ctx.fillRect(px, py, w, h);
        ctx.fillStyle = g;
        ctx.fillRect(px, py, w, h);
        // Dark forest-bronze window mullions
        ctx.fillStyle = "#1f2a26";
        ctx.fillRect(px + w * 0.47, py, 2.6, h);
        ctx.fillRect(px, py + h * 0.47, w, 2.4);
        // Cream precast window sill
        ctx.fillStyle = "#f0e4ce";
        ctx.fillRect(px - 3.0, py + h + 0.5, w + 6.0, 3.6);
      }
    }
  }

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
 * Helper to create a curved vertical waterfall wave side cheek (2D profile extruded along X)
 * so One57's curved sloping wave roofs are 100% solid & watertight from all 360° angles.
 */
function addCurvedWaveShell(
  parent,
  {
    xMin,
    xMax,
    zNorth,
    zSouth,
    yBot,
    yTop,
    waveMat,
    metalMat,
    metalTint = 0xdce6f0,
    segs = 14,
  }
) {
  const width = xMax - xMin;
  const cx = (xMin + xMax) * 0.5;
  const depth = zSouth - zNorth;
  const h = yTop - yBot;

  // Smooth sweeping wave curve from (zSouth, yBot) arching forward-and-up to (zNorth, yTop)
  const curveZ = (t) => {
    // Cosine crest: steeper near bottom, curving gracefully back toward the north crest!
    const s = Math.pow(Math.max(0, Math.min(1, t)), 1.35);
    return zSouth - depth * (1.0 - Math.cos(s * Math.PI * 0.5));
  };

  // Build watertight extruded side profile along X:
  // Shape in (X_s = z, Y_s = y), then rotateY(-PI/2) maps:
  //   (X_s, Y_s, Z_extrude) -> (-Z_extrude, Y_s, X_s)
  // To keep mapping crystal clear & non-inverted, build exact lofted prisms per vertical slice
  // OR build a clean closed curved BufferGeometry directly in local (x, y, z)!
  const pos = [];
  const pushTri = (a, b, c) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);

  const ptsZ = [];
  const ptsY = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    ptsZ.push(curveZ(t));
    ptsY.push(yBot + t * h);
  }

  // 1. Curved South-and-Sky-facing Waterfall Glass Surface (outward normal +Z/+Y)
  for (let i = 0; i < segs; i++) {
    const z0 = ptsZ[i], y0 = ptsY[i];
    const z1 = ptsZ[i + 1], y1 = ptsY[i + 1];
    // (xMin, y0, z0) -> (xMax, y0, z0) -> (xMax, y1, z1) -> (xMin, y1, z1)
    pushTri([xMin, y0, z0], [xMax, y0, z0], [xMax, y1, z1]);
    pushTri([xMin, y0, z0], [xMax, y1, z1], [xMin, y1, z1]);
  }
  // 2. Vertical North Back Face (outward normal -Z)
  pushTri([xMax, yBot, zNorth], [xMin, yBot, zNorth], [xMin, yTop, zNorth]);
  pushTri([xMax, yBot, zNorth], [xMin, yTop, zNorth], [xMax, yTop, zNorth]);
  // 3. Solid Curved West (-X) & East (+X) Side Cheek Walls
  for (let i = 0; i < segs; i++) {
    const z0 = ptsZ[i], y0 = ptsY[i];
    const z1 = ptsZ[i + 1], y1 = ptsY[i + 1];
    // West (-X) outward normal: (-1, 0, 0)
    pushTri([xMin, y0, zNorth], [xMin, y0, z0], [xMin, y1, z1]);
    pushTri([xMin, y0, zNorth], [xMin, y1, z1], [xMin, y1, zNorth]);
    // East (+X) outward normal: (+1, 0, 0)
    pushTri([xMax, y0, z0], [xMax, y0, zNorth], [xMax, y1, zNorth]);
    pushTri([xMax, y0, z0], [xMax, y1, zNorth], [xMax, y1, z1]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, waveMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);

  // Crisp silver-titanium curved rib arches along the waterfall crest
  const ribCount = Math.max(2, Math.round(width / 5.5));
  for (let r = 0; r <= ribCount; r++) {
    const rx = xMin + (r / ribCount) * width;
    for (let i = 0; i < segs; i += 2) {
      const iNext = Math.min(segs, i + 2);
      const p0 = new THREE.Vector3(rx, ptsY[i], ptsZ[i] + 0.14);
      const p1 = new THREE.Vector3(rx, ptsY[iNext], ptsZ[iNext] + 0.14);
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      if (len < 0.08) continue;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32, len + 0.12, 0.36), metalMat);
      rib.position.copy(p0).addScaledVector(dir, 0.5);
      rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      rib.castShadow = false;
      rib.userData.tintColor = metalTint;
      parent.add(rib);
    }
  }
  // Razor crest bar along the north ridge at exact yTop
  const crest = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 0.52, 0.62), metalMat);
  crest.position.set(cx, yTop - 0.26, zNorth + 0.22);
  crest.userData.tintColor = metalTint;
  parent.add(crest);
}

/**
 * Helper: Offset a 3D quad slightly outward along its face normal so 3D diagrid ribs
 * sit proud of angled glass faces with crisp relief and zero z-fighting.
 */
function offsetQuadOutward(pBL, pBR, pTL, pTR, dist) {
  const a = new THREE.Vector3(...pBL);
  const b = new THREE.Vector3(...pBR);
  const c = new THREE.Vector3(...pTL);
  const d = new THREE.Vector3(...pTR);
  const nrm = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  return {
    pBL: a.addScaledVector(nrm, dist),
    pBR: b.addScaledVector(nrm, dist),
    pTL: c.addScaledVector(nrm, dist),
    pTR: d.addScaledVector(nrm, dist),
  };
}

/**
 * Helper: Build a regular/chamfered octagon ring of [x, y, z] vertices centered at (cx, cz).
 */
function makeOctagonRing(cx, cz, radius, y) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8; // flat faces aligned with N/S/E/W!
    pts.push([cx + Math.cos(a) * radius, y, cz - Math.sin(a) * radius]);
  }
  return pts;
}

// ============================================================================
// MAIN DISTRICT 9 BUILDER EXPORT
// ============================================================================

export function buildBillionairesCpsColumbus(ctx) {
  const {
    nightEmissives,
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
    addFoundationApron,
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

  // ==========================================================================
  // 1. ONE57 (157 West 57th St — BIN 1088565 — Exact 306.0m)
  //    Christian de Portzamparc's Cascading Blue-and-Silver Pixelated Waterfall
  //    Glass Supertall + Curved Wave-Crested Roof Crown + Park Hyatt Portal!
  //    Materials: 3 DC (waterfall glass, brushed titanium/bronze metal, wave glass)
  // ==========================================================================
  {
    const o57 = placeAt(40.765515, -73.979016, -0.507651);
    o57.name = "One57_157W57";
    o57.userData = { heroBin: 1088565, heroName: "One57" };

    const wfTex = makeOne57WaterfallTexture({ isEmissive: false });
    const wfEm = makeOne57WaterfallTexture({ isEmissive: true });
    const wfPbr = makeFacadePbrMap({
      cols: 12,
      rows: 24,
      winW: 0.90,
      winH: 0.86,
      matRough: 0.24,
      matMetal: 0.78,
      winRough: 0.07,
      winMetal: 0.64,
    });

    const o57MetalMat = createPatinaMetalMaterial({
      color: 0xdce6f0,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.42,
      seed: 91.1,
      vertexColors: true,
    });
    const o57GlassMat = createImperfectGlassMaterial({
      color: 0xdaf0ff,
      map: wfTex,
      roughnessMap: wfPbr,
      metalnessMap: wfPbr,
      emissive: 0xffe9b5,
      emissiveMap: wfEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.76,
      paneW: 20 / 12,
      paneH: 48 / 24,
      rollerWave: 1.24,
      iridescence: 0.46,
      metricTile: [20, 48],
      roofMat: o57MetalMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 91.2,
      vertexColors: true,
    });
    // Unbroken mirror-blue wave glass (no roofMat split so the curved wave crown stays pure glass!)
    // Subtle nocturnal sapphire wash (baseIntensity 0.38) so curved wave crests never over-bloom at night!
    const o57WaveMat = createImperfectGlassMaterial({
      color: 0x84b6dc,
      emissive: 0x4e84b8,
      roughness: 0.06,
      metalness: 0.66,
      envMapIntensity: 1.80,
      paneW: 2.0,
      paneH: 3.0,
      rollerWave: 1.22,
      iridescence: 0.48,
      nightEmissives,
      dayBase: 0.03,
      baseIntensity: 0.38,
      seed: 91.3,
      vertexColors: true,
    });

    // 1. Exact Multi-Zone Park Hyatt Podium & Sub-Foundation Aprons (strictly inside 20-pt DoITT footprint!)
    //    Zone A: North 58th St low podium (-21.8..+0.6, z = -35.8..-12.0)
    //    Zone B: Mid-West spine (-16.8..+0.6, z = -12.0..-5.5)
    //    Zone C: Central 57th St podium (-16.8..+11.3, z = -5.5..+24.7)
    //    Zone D: East 57th St podium (+11.3..+31.2, z = +3.8..+24.7)
    addBox(o57, 22.4, 34.4, 23.8, -2.4, o57GlassMat, -10.6, -23.9, 0, true, 0xc8ddf0);
    addBox(o57, 17.4, 40.4,  6.7, -2.4, o57GlassMat,  -8.1,  -8.7, 0, true, 0xd4e8fa);
    addBox(o57, 28.1, 40.4, 30.2, -2.4, o57GlassMat,  -2.75,  9.6, 0, true, 0xdceeff);
    addBox(o57, 19.9, 38.4, 20.9, -2.4, o57GlassMat,  21.25, 14.25, 0, true, 0xc2daf0);

    addFoundationApron(o57, 22.4, 23.8, -10.6, -23.9, -2.6, 0.05);
    addFoundationApron(o57, 17.4,  6.7,  -8.1,  -8.7, -2.6, 0.05);
    addFoundationApron(o57, 28.1, 30.2,  -2.75,  9.6, -2.6, 0.05);
    addFoundationApron(o57, 19.9, 20.9,  21.25, 14.25, -2.6, 0.05);

    // Park Hyatt dark-bronze architectural storefront base belt along 57th St (+Z = +24.7m)
    addBox(o57, 48.2, 1.35, 0.75, 11.4, o57MetalMat, 7.2, 24.75, 0, false, 0x3b2f23);
    addBox(o57, 48.2, 1.15, 0.75, 37.6, o57MetalMat, 7.2, 24.75, 0, false, 0xd4e2ee);

    // Park Hyatt 57th St Grand Dark-Bronze Marquee Portal + One57 Residential 57th St Portal + 58th St Portal
    addGrandRevolvingPortal(o57, 8.2, 24.65, 0, 16.0, 10.6, {
      frameMat: o57MetalMat,
      frameTint: 0x3a2d22,
      accentMat: o57MetalMat,
      accentTint: 0x8c6d45,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0x2b2d32,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.15,
    });
    addGrandRevolvingPortal(o57, -8.4, 24.65, 0, 10.4, 8.8, {
      frameMat: o57MetalMat,
      frameTint: 0x3a2d22,
      accentMat: o57MetalMat,
      accentTint: 0x9c7c52,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0x2b2d32,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
    addGrandRevolvingPortal(o57, -10.6, -35.75, Math.PI, 10.0, 7.8, {
      frameMat: o57MetalMat,
      frameTint: 0x3a2d22,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0x32363d,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.5,
      canopyY: 3.75,
    });

    // 2. Christian de Portzamparc's Sculpted Cascading Pixelated Waterfall Volumes!
    //    Steps dramatically down BOTH Eastward (toward 6th Ave) AND Southward (toward 57th St)!
    //    Tier A (Tallest West-North Spine): x = [-16.8, +0.6], z = [-18.8, +4.2], 38m -> 276m
    addBox(o57, 17.4, 238.0, 23.0, 38.0, o57GlassMat, -8.1, -7.3, 0, true, 0xe2f2ff);
    //    Tier B (Upper-Mid South-Center Cascade): x = [-16.8, +9.4], z = [-5.2, +15.2], 38m -> 240m
    addBox(o57, 26.2, 202.0, 20.4, 38.0, o57GlassMat, -3.7,  5.0, 0, true, 0xc8e2f8);
    //    Tier C (Mid-East Waterfall Cascade): x = [+9.4, +21.6], z = [+3.8, +18.6], 36m -> 208m
    addBox(o57, 12.2, 172.0, 14.8, 36.0, o57GlassMat, 15.5, 11.2, 0, true, 0xb2d2ee);
    //    Tier D (Lower-East Waterfall Cascade): x = [+21.6, +31.0], z = [+3.8, +21.8], 36m -> 114m
    addBox(o57,  9.4,  78.0, 18.0, 36.0, o57GlassMat, 26.3, 12.8, 0, true, 0x9ec4e6);
    //    Tier E (Lower-South 57th St Step): x = [-16.8, +6.4], z = [+15.2, +22.2], 38m -> 104m
    addBox(o57, 23.2,  66.0,  7.0, 38.0, o57GlassMat, -5.2, 18.7, 0, true, 0xcce4f8);

    // Sculpted Pixelated Vertical Cobalt & Silver Accent Curtain Bands on East & West Waterfall Flanks!
    // Uses o57GlassMat (window-grid emissiveMap) so vertical strips preserve crisp daytime cobalt/silver contrast
    // and never turn into solid neon stripes at night!
    const pixelStrips = [
      // [x, z, yBot, yTop, w, d, tint]
      [-17.0, -14.2,  42, 272, 0.45, 3.8, 0x2a5c94],
      [-17.0,  -7.5,  42, 275, 0.45, 4.2, 0xd4e8fa],
      [-17.0,   0.2,  42, 262, 0.45, 4.4, 0x1c4270],
      [-17.0,   8.6,  42, 238, 0.45, 4.0, 0x8bb6da],
      [  0.8, -14.0,  42, 274, 0.45, 3.6, 0x225086],
      [  9.6,   9.0,  40, 236, 0.45, 4.6, 0xd8ecfc],
      [ 21.8,  10.8,  38, 204, 0.45, 4.2, 0x285a90],
      [ 31.2,  12.6,  38, 112, 0.45, 5.2, 0x8db8dc],
    ];
    for (const [px, pz, yb, yt, pw, pd, tint] of pixelStrips) {
      addBox(o57, pw, yt - yb, pd, yb, o57GlassMat, px, pz, 0, false, tint);
    }

    // Crisp Horizontal Silver-Titanium Setback Terrace Fascias & Mechanical Louver Bands
    for (const my of [96, 152, 206, 240, 274]) {
      const mw = my <= 104 ? 26.8 : my <= 240 ? 26.6 : 17.8;
      const md = my <= 240 ? 20.8 : 23.4;
      const mx = my <= 240 ? -3.7 : -8.1;
      const mz = my <= 240 ?  5.0 : -7.3;
      addBox(o57, mw, 2.2, md, my, o57MetalMat, mx, mz, 0, false, 0xcad8e6);
    }

    // 3. ICONIC CURVED WAVE-CRESTED SLOPING WATERFALL ROOF CROWNS (Exact 306.0m Peak!)
    //    Main Summit Waterfall Wave arching smoothly from y=276m (z=+4.2) up to EXACT 306.0m (z=-18.8)!
    addCurvedWaveShell(o57, {
      xMin: -16.8,
      xMax: 0.6,
      zNorth: -18.8,
      zSouth: 4.2,
      yBot: 276.0,
      yTop: 306.0,
      waveMat: o57WaveMat,
      metalMat: o57MetalMat,
      metalTint: 0xe6f0fa,
      segs: 16,
    });
    //    Upper-Mid Waterfall Wave (240m -> 266m)
    addCurvedWaveShell(o57, {
      xMin: -16.8,
      xMax: 9.4,
      zNorth: -5.2,
      zSouth: 15.2,
      yBot: 240.0,
      yTop: 266.0,
      waveMat: o57WaveMat,
      metalMat: o57MetalMat,
      metalTint: 0xdce8f4,
      segs: 12,
    });
    //    Mid-East Waterfall Wave (208m -> 230m)
    addCurvedWaveShell(o57, {
      xMin: 9.4,
      xMax: 21.6,
      zNorth: 3.8,
      zSouth: 18.6,
      yBot: 208.0,
      yTop: 230.0,
      waveMat: o57WaveMat,
      metalMat: o57MetalMat,
      metalTint: 0xd2e0ee,
      segs: 10,
    });
    //    Lower-East Waterfall Wave (114m -> 129m) & Lower-South 57th St Wave (104m -> 119m)
    addCurvedWaveShell(o57, {
      xMin: 21.6,
      xMax: 31.0,
      zNorth: 3.8,
      zSouth: 21.8,
      yBot: 114.0,
      yTop: 129.0,
      waveMat: o57WaveMat,
      metalMat: o57MetalMat,
      metalTint: 0xcbdbe8,
      segs: 8,
    });
    addCurvedWaveShell(o57, {
      xMin: -16.8,
      xMax: 6.4,
      zNorth: 15.2,
      zSouth: 22.2,
      yBot: 104.0,
      yTop: 119.0,
      waveMat: o57WaveMat,
      metalMat: o57MetalMat,
      metalTint: 0xcbdbe8,
      segs: 8,
    });
  }

  // ==========================================================================
  // 2. 53W53 / MoMA EXPANSION TOWER (53 West 53rd St — BIN 1090777 — Exact 320.0m)
  //    Jean Nouvel's Asymmetric Tapering Crystalline Dark-Steel Diagrid Supertall
  //    rising into 3 Razor-Sharp Diagonal Peaks + 53rd St MoMA Museum Lobby!
  //    Materials: 3 DC (smoky diagrid glass, charcoal exoskeleton steel, peak glass)
  // ==========================================================================
  {
    const m53 = placeAt(40.761825, -73.978162, -0.50503);
    m53.name = "MoMA_Tower_53W53";
    m53.userData = { heroBin: 1090777, heroName: "53W53 (MoMA Expansion Tower)" };

    const m53Tex = makeFacadeTexture({
      bg: "#34414e",
      win: "#475c70",
      winDeep: "#1e2a38",
      mullion: "#222933",
      sill: "#586878",
      cols: 8,
      rows: 18,
      winW: 0.88,
      winH: 0.84,
      diagrid: { color: "#1c222a", width: 7.5, floorsPerModule: 4 },
      glassVariance: 1.30,
      seedOffset: 92,
    });
    const m53Em = makeFacadeTexture({
      lit: "#ffe8bc",
      cols: 8,
      rows: 18,
      winW: 0.88,
      winH: 0.84,
      diagrid: { floorsPerModule: 4, width: 7.5 },
      isEmissive: true,
      seedOffset: 92,
    });
    const m53Pbr = makeFacadePbrMap({
      cols: 8,
      rows: 18,
      winW: 0.88,
      winH: 0.84,
      matRough: 0.30,
      matMetal: 0.82,
      winRough: 0.06,
      winMetal: 0.66,
      diagrid: { floorsPerModule: 4, width: 7.5 },
    });

    const m53DiagridMat = createPatinaMetalMaterial({
      color: 0x242a33,
      roughness: 0.30,
      metalness: 0.84,
      patina: 0.04,
      patinaColor: 0x3b4856,
      envMapIntensity: 1.36,
      seed: 92.1,
      vertexColors: true,
    });
    const m53GlassMat = createImperfectGlassMaterial({
      color: 0x9eb4c8,
      map: m53Tex,
      roughnessMap: m53Pbr,
      metalnessMap: m53Pbr,
      emissive: 0xffe4ae,
      emissiveMap: m53Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.78,
      paneW: 18 / 8,
      paneH: 42 / 18,
      rollerWave: 1.18,
      iridescence: 0.44,
      metricTile: [18, 42],
      roofMat: m53DiagridMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 92.2,
      vertexColors: true,
    });
    const m53PeakMat = createImperfectGlassMaterial({
      color: 0xd0e2f2,
      emissive: 0xd8ecff,
      roughness: 0.07,
      metalness: 0.56,
      envMapIntensity: 1.72,
      paneW: 2.0,
      paneH: 3.4,
      rollerWave: 1.0,
      iridescence: 0.46,
      nightEmissives,
      dayBase: 0.14,
      baseIntensity: 1.95,
      seed: 92.3,
      vertexColors: true,
    });

    // 1. MoMA Expansion Glass Museum Podium & Foundation Aprons (strictly inside 13-pt DoITT footprint!)
    //    South 53rd St gallery wing: x = [-17.8, +8.3], z = [+1.5, +31.6]
    //    North 54th St core:         x = [-11.8, +12.8], z = [-28.8, +1.5]
    //    NE 54th St gallery bays:    x = [+12.8, +20.5], z = [-28.8, -11.0] & z = [-5.7, +1.3]
    addBox(m53, 26.1, 34.4, 30.1, -2.4, m53GlassMat, -4.75,  16.55, 0, true, 0xaec2d4);
    addBox(m53, 24.6, 34.4, 30.3, -2.4, m53GlassMat,  0.50, -13.65, 0, true, 0xa6bacd);
    addBox(m53,  7.7, 28.4, 17.8, -2.4, m53GlassMat, 16.65, -19.90, 0, true, 0xa2b6c8);
    addBox(m53,  7.7, 28.4,  7.0, -2.4, m53GlassMat, 16.65,  -2.20, 0, true, 0xa2b6c8);

    addFoundationApron(m53, 26.1, 30.1, -4.75,  16.55, -2.6, 0.05);
    addFoundationApron(m53, 24.6, 30.3,  0.50, -13.65, -2.6, 0.05);
    addFoundationApron(m53,  7.7, 17.8, 16.65, -19.90, -2.6, 0.05);
    addFoundationApron(m53,  7.7,  7.0, 16.65,  -2.20, -2.6, 0.05);

    // Crisp blackened-steel MoMA gallery podium cornice & vertical double-height museum storefront mullions
    addParapetRim(m53, 26.4, 30.4, 31.6, 1.3, 0.9, m53DiagridMat, -4.75, 16.55);
    addParapetRim(m53, 24.9, 30.6, 31.6, 1.3, 0.9, m53DiagridMat,  0.50, -13.65);
    // Illuminated double-height MoMA 53rd St glass museum lobby showcase wall (z = +31.65m)
    addTintedBox(m53, 23.6, 10.6, 0.16, 0.2, sharedWarmLobbyMat, -4.75, 31.52, 0xfff0d4, false);
    addTintedBox(m53, 23.8, 10.8, 0.08, 0.1, sharedPortalGlassMat, -4.75, 31.68, null, false);
    for (let mx = -16.5; mx <= 7.0; mx += 3.9) {
      addBox(m53, 0.34, 32.0, 0.65, 0.0, m53DiagridMat, mx, 31.72, 0, false);
    }
    // 53rd St Grand MoMA Museum Portal & 54th St Private Residential Portal
    addGrandRevolvingPortal(m53, -4.8, 31.65, 0, 16.2, 10.8, {
      frameMat: m53DiagridMat,
      surroundMat: m53DiagridMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.1,
      canopyY: 4.15,
    });
    addGrandRevolvingPortal(m53, 0.5, -28.8, Math.PI, 11.4, 8.6, {
      frameMat: m53DiagridMat,
      surroundMat: m53DiagridMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.7,
      canopyY: 3.85,
    });

    // Helper: Loft a 4-corner tapering crystalline shaft & wrap all 4 leaning faces in 3D charcoal diagrid!
    function buildDiagridFacetedPrism(botCorners, topCorners, baysNS, baysEW, tiersY, strutW, wrapFaces = [0, 1, 2, 3], mat = m53GlassMat) {
      addLoftedPrism(m53, botCorners, topCorners, mat, true, null, true);
      // Corner edge arris steel ribs (Jean Nouvel's bold structural corner spines!)
      for (let i = 0; i < 4; i++) {
        addRibStrut(m53, botCorners[i], topCorners[i], strutW * 1.35, strutW * 1.35, m53DiagridMat, true);
      }
      // 3D Structural Diagrid Exoskeleton Panels wrapping leaning faces!
      for (const fIdx of wrapFaces) {
        const j = (fIdx + 1) % 4;
        const isEW = fIdx === 1 || fIdx === 3;
        const q = offsetQuadOutward(botCorners[fIdx], botCorners[j], topCorners[fIdx], topCorners[j], 0.22);
        addDiagridPanel(m53, {
          pBL: q.pBL,
          pBR: q.pBR,
          pTL: q.pTL,
          pTR: q.pTR,
          baysX: isEW ? baysEW : baysNS,
          tiersY,
          strutWidth: strutW,
          strutDepth: strutW * 0.92,
          includeHorizBelts: true,
          beltEvery: 2,
          mat: m53DiagridMat,
          castShadow: true,
        });
      }
    }

    // 2. Lower Monolithic Tapering Diagrid Base Shaft (32m -> 136m)
    //    Vertices in CCW order looking from +Y (West-North -> West-South -> East-South -> East-North):
    //    Strictly inside core x in [-11.8, +8.3], z in [-27.6, +30.4]!
    const lowerBot = [
      [-11.8,  32.0, -27.4], // 0: NW
      [-11.8,  32.0,  30.4], // 1: SW
      [  8.2,  32.0,  30.4], // 2: SE
      [  8.2,  32.0, -27.4], // 3: NE
    ];
    const lowerTop = [
      [-10.4, 136.0, -24.8], // 0: NW
      [-10.6, 136.0,  27.8], // 1: SW
      [  7.4, 136.0,  27.8], // 2: SE
      [  7.6, 136.0, -24.8], // 3: NE
    ];
    buildDiagridFacetedPrism(lowerBot, lowerTop, 4, 2, 6, 0.72);

    // 3. THREE DISTINCT RAZOR-SHARP ASYMMETRIC DIAGONAL PEAKS / TRI-SPIRES (136m -> 320.0m)!

    // --- PEAK A: North-East Shoulder Faceted Spire (136m -> 244.0m, diagonal bevel sloping N) ---
    const peakABot = [
      [-10.4, 136.0, -24.8],
      [-10.2, 136.0,  -6.5],
      [  7.4, 136.0,  -6.5],
      [  7.6, 136.0, -24.8],
    ];
    const peakAMid = [
      [ -7.2, 212.0, -20.2],
      [ -8.2, 212.0,  -7.2],
      [  6.0, 212.0,  -7.2],
      [  5.2, 212.0, -20.2],
    ];
    // Razor asymmetric diagonal crystal tip (south edge peaks at 244.0m, north bevel slopes down to 224.0m!)
    const peakATip = [
      [ -3.4, 224.0, -14.8],
      [ -4.2, 244.0,  -8.4],
      [  3.6, 244.0,  -8.4],
      [  2.8, 224.0, -14.8],
    ];
    buildDiagridFacetedPrism(peakABot, peakAMid, 2, 2, 4, 0.64, [0, 2, 3]);
    buildDiagridFacetedPrism(peakAMid, peakATip, 1, 1, 2, 0.56, [0, 2, 3], m53PeakMat);

    // --- PEAK B: South (53rd St) Crystalline Spire (136m -> 286.0m, diagonal bevel sloping S) ---
    const peakBBot = [
      [-10.5, 136.0,   7.5],
      [-10.6, 136.0,  27.8],
      [  7.4, 136.0,  27.8],
      [  7.4, 136.0,   7.5],
    ];
    const peakBMid = [
      [ -8.4, 232.0,   8.2],
      [ -6.8, 232.0,  22.6],
      [  5.4, 232.0,  22.6],
      [  6.2, 232.0,   8.2],
    ];
    // Razor asymmetric diagonal crystal tip (north edge peaks at 286.0m, south bevel slopes down to 258.0m!)
    const peakBTip = [
      [ -4.6, 286.0,   9.4],
      [ -3.2, 258.0,  16.8],
      [  2.8, 258.0,  16.8],
      [  3.8, 286.0,   9.4],
    ];
    buildDiagridFacetedPrism(peakBBot, peakBMid, 2, 2, 5, 0.66, [0, 1, 2]);
    buildDiagridFacetedPrism(peakBMid, peakBTip, 1, 1, 2, 0.58, [0, 1, 2], m53PeakMat);

    // --- PEAK C: Tallest Central Main Razor Spire (136m -> EXACT 320.0m!) ---
    const peakCBot = [
      [-10.4, 136.0, -10.5],
      [-10.5, 136.0,  11.5],
      [  7.4, 136.0,  11.5],
      [  7.5, 136.0, -10.5],
    ];
    const peakCMid = [
      [ -7.8, 248.0,  -8.4],
      [ -7.8, 248.0,   9.2],
      [  5.6, 248.0,   9.2],
      [  5.8, 248.0,  -8.4],
    ];
    const peakCUpper = [
      [ -5.0, 294.0,  -6.2],
      [ -5.2, 294.0,   6.8],
      [  3.6, 294.0,   6.8],
      [  3.8, 294.0,  -6.2],
    ];
    // Razor asymmetric diagonal blade peak reaching EXACT 320.0m on its eastern-central ridge!
    const peakCTip = [
      [ -2.2, 305.8,  -3.2],
      [ -2.4, 313.8,   3.4],
      [  1.4, 319.75,  2.8],
      [  1.6, 315.8,  -2.6],
    ];
    buildDiagridFacetedPrism(peakCBot, peakCMid, 2, 2, 6, 0.68);
    buildDiagridFacetedPrism(peakCMid, peakCUpper, 2, 2, 3, 0.60);
    buildDiagridFacetedPrism(peakCUpper, peakCTip, 1, 1, 2, 0.52, [0, 1, 2, 3], m53PeakMat);
  }

  // ==========================================================================
  // 3. 220 CENTRAL PARK SOUTH (BIN 1090184 — Exact 290.2m)
  //    Robert A.M. Stern's Pale Alabama Limestone Neo-Classical Supertall
  //    + Low-Rise Central Park South Villa + Porte-Cochère & Rooftop Temple!
  //    Materials: 3 DC (limestone facade, carved limestone trim, dark bronze)
  // ==========================================================================
  {
    const cps = placeAt(40.766971, -73.980564, -0.500276);
    cps.name = "Central_Park_South_220";
    cps.userData = { heroBin: 1090184, heroName: "220 Central Park South" };

    const cpsTex = makeFacadeTexture({
      bg: "#ede6d8",
      win: "#283542",
      winDeep: "#161e28",
      mullion: "#3a3128",
      sill: "#f6f0e4",
      cols: 8,
      rows: 14,
      winW: 0.62,
      winH: 0.66,
      verticalRibs: true,
      ribWidth: 0.14,
      horizontalBands: true,
      glassVariance: 1.05,
      rainStreaks: 0.35,
      seedOffset: 93,
    });
    const cpsEm = makeFacadeTexture({
      lit: "#ffe3a4",
      cols: 8,
      rows: 14,
      winW: 0.62,
      winH: 0.66,
      isEmissive: true,
      seedOffset: 93,
    });
    const cpsPbr = makeFacadePbrMap({
      cols: 8,
      rows: 14,
      winW: 0.62,
      winH: 0.66,
      matRough: 0.76,
      matMetal: 0.04,
      winRough: 0.09,
      winMetal: 0.56,
    });

    const cpsTrimStoneMat = createWeatheredStoneMaterial({
      color: 0xf1eadc,
      roughness: 0.74,
      metalness: 0.04,
      weathering: 0.42,
      blockW: 1.8,
      blockH: 0.72,
      seed: 93.1,
      vertexColors: true,
    });
    const cpsFacadeMat = createWeatheredStoneMaterial({
      color: 0xf0e9dc,
      map: cpsTex,
      roughnessMap: cpsPbr,
      metalnessMap: cpsPbr,
      emissive: 0xffe09c,
      emissiveMap: cpsEm,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.44,
      metricTile: [18, 38],
      roofMat: cpsTrimStoneMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 93.2,
      vertexColors: true,
    });
    const cpsBronzeMat = createPatinaMetalMaterial({
      color: 0x42362a,
      roughness: 0.28,
      metalness: 0.80,
      patina: 0.08,
      patinaColor: 0x4d7362,
      envMapIntensity: 1.32,
      seed: 93.3,
      vertexColors: true,
    });

    // 1. Exact L-Shaped DoITT Foundation Aprons & Classical Rusticated Base
    //    South bar (W 58th St): x = [-35.0, +24.8], z = [-6.8, +23.0]
    //    North arm (CPS Villa): x = [+3.0, +24.8], z = [-36.8, -6.8]
    addFoundationApron(cps, 59.8, 29.8, -5.1,   8.1, -2.8, 0.05);
    addFoundationApron(cps, 21.8, 30.0, 13.9, -21.8, -2.8, 0.05);

    // Low classical limestone motor-court garden gallery linking Tower & Villa (z = -6.7..+2.8)
    addBox(cps, 59.4, 15.8,  9.8, -2.4, cpsFacadeMat,    -5.1, -1.8);
    addBox(cps, 60.2,  1.2, 10.6, 13.0, cpsTrimStoneMat, -5.1, -1.8);
    addParapetRim(cps, 59.6, 10.0, 14.2, 1.35, 0.85, cpsTrimStoneMat, -5.1, -1.8);

    // 2. LOW-RISE CENTRAL PARK SOUTH VILLA (North-East Arm: x = +3.1..+24.7, z = -36.6..-6.8!)
    //    Steps gracefully back from Central Park South (z = -36.6m) up to 84m!
    addBox(cps, 21.6, 29.4, 29.8, -2.4, cpsFacadeMat, 13.9, -21.7); // 0 -> 27m parkfront base
    addBox(cps, 22.4,  1.4, 30.6, 26.4, cpsTrimStoneMat, 13.9, -21.7); // 6th-fl classical stone cornice
    addParapetRim(cps, 21.8, 29.8, 27.8, 1.2, 0.75, cpsTrimStoneMat, 13.9, -21.7);
    addBox(cps, 21.4, 27.0, 21.6, 27.0, cpsFacadeMat, 13.9, -20.8); // 27 -> 54m
    addBox(cps, 22.0,  1.3, 22.2, 53.2, cpsTrimStoneMat, 13.9, -20.8);
    addBox(cps, 21.0, 20.0, 16.0, 54.0, cpsFacadeMat, 13.9, -20.0); // 54 -> 74m
    addBox(cps, 21.6,  1.2, 16.6, 73.2, cpsTrimStoneMat, 13.9, -20.0);
    // Villa Crowning Limestone Penthouse Loggia & Cornice (74 -> 84.5m)
    addBox(cps, 18.2, 10.2, 11.4, 74.0, cpsFacadeMat, 13.9, -20.0);
    addBox(cps, 19.2,  1.5, 12.4, 83.2, cpsTrimStoneMat, 13.9, -20.0);
    // Rhythmic pale-limestone pilasters along CPS Villa North face (-Z)
    for (let px = 4.2; px <= 23.8; px += 3.9) {
      addBox(cps, 0.85, 27.2, 0.65, 0.0, cpsTrimStoneMat, px, -36.7);
    }

    // Central Park South Bronze-and-Limestone Porte-Cochère Grand Entrance (facing Central Park -Z!)
    addGrandRevolvingPortal(cps, 13.9, -36.6, Math.PI, 12.8, 9.2, {
      frameMat: cpsBronzeMat,
      accentMat: cpsBronzeMat,
      accentTint: 0x8d6e42,
      surroundMat: cpsTrimStoneMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.2,
      canopyY: 4.1,
    });
    // Flanking classical limestone porte-cochère piers & bronze marquee wing along CPS
    for (const side of [-1, 1]) {
      addBox(cps, 1.35, 5.2, 1.35, 0.0, cpsTrimStoneMat, 13.9 + side * 7.8, -38.0);
    }

    // 3. ROBERT A.M. STERN'S 290.2m ALABAMA LIMESTONE NEO-CLASSICAL SUPERTALL TOWER
    //    Positioned on South-West Bar (x = -34.6..+4.4, z = +2.6..+22.8, centered at cx = -15.1, cz = +12.7)
    const tx = -15.1;
    const tz = 12.7;

    // 3a. Rusticated Limestone Base Podium spanning W 58th St (0 -> 20m) + W 58th St Porte-Cochère!
    addBox(cps, 59.4, 22.4, 20.2, -2.4, cpsFacadeMat,    -5.1, 12.7);
    addBox(cps, 60.4,  1.5, 21.0, 19.4, cpsTrimStoneMat, -5.1, 12.7);
    addGrandRevolvingPortal(cps, tx, 22.8, 0, 14.2, 9.8, {
      frameMat: cpsBronzeMat,
      accentMat: cpsBronzeMat,
      accentTint: 0x8d6e42,
      surroundMat: cpsTrimStoneMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.3,
      canopyY: 4.15,
    });

    // 3b. East Classical Limestone Shoulder Wing (x = +4.2..+8.8, z = +6.2..+20.2, 20 -> 165m)
    addBox(cps, 4.6, 145.0, 14.0, 20.0, cpsFacadeMat, 6.5, 13.2);
    addBox(cps, 5.2,   1.6, 14.8, 164.2, cpsTrimStoneMat, 6.5, 13.2);
    addParapetRim(cps, 4.8, 14.2, 165.8, 1.4, 0.55, cpsBronzeMat, 6.5, 13.2);

    // 3c. Main Symmetrical Pre-War Limestone Shaft (20m -> 259m, W = 38.8m x D = 17.8m!)
    addBox(cps, 38.8, 239.0, 17.8, 20.0, cpsFacadeMat, tx, tz);
    // Bold vertical honed-limestone corner piers & rhythmic tripartite column bays up North & South faces!
    for (const px of [-34.2, -29.6, -22.2, -15.1, -8.0, -0.6, 4.0]) {
      const isCorner = px < -32 || px > 2;
      const pierW = isCorner ? 1.55 : 1.05;
      addBox(cps, pierW, 239.0, 0.85, 20.0, cpsTrimStoneMat, px, tz + 8.95);
      addBox(cps, pierW, 239.0, 0.85, 20.0, cpsTrimStoneMat, px, tz - 8.95);
    }
    // Deep recessed bronze spandrel grilles & classical limestone horizontal belt courses
    for (const by of [62, 114, 165, 212, 258]) {
      addBox(cps, 39.8, 1.65, 18.8, by, cpsTrimStoneMat, tx, tz);
      addBox(cps, 39.3, 0.45, 18.3, by - 0.55, cpsBronzeMat, tx, tz);
    }

    // 3d. Symmetrical Pre-War Setback Loggia Tiers (259m -> 274m -> 284m)
    //     Center body (W = 29.8m x D = 17.6m) + narrower East/West shoulder bays creating corner loggia terraces!
    addBox(cps, 29.8, 15.0, 17.6, 259.0, cpsFacadeMat, tx, tz);
    addBox(cps, 38.2, 15.0,  8.6, 259.0, cpsFacadeMat, tx, tz);
    addBox(cps, 30.8,  1.5, 18.6, 273.2, cpsTrimStoneMat, tx, tz);
    // Corner bronze Juliet loggia terrace railings at 259m setbacks
    for (const sx of [-17.2, 17.2]) {
      for (const sz of [-6.6, 6.6]) {
        addParapetRim(cps, 4.4, 4.4, 259.5, 1.35, 0.25, cpsBronzeMat, tx + sx, tz + sz);
      }
    }

    // 3e. CROWNING ROOFTOP TEMPLE-PAVILION CORNICE reaching EXACT 290.2m!
    //     Classical colonnaded limestone penthouse temple (274m -> 288.4m)
    addBox(cps, 28.4, 14.2, 14.6, 274.0, cpsFacadeMat, tx, tz);
    // Classical temple colonnade piers encircling the rooftop pavilion (North, South, East, West!)
    for (let px = tx - 13.6; px <= tx + 13.8; px += 4.55) {
      addBox(cps, 1.15, 13.6, 1.15, 274.4, cpsTrimStoneMat, px, tz + 7.45);
      addBox(cps, 1.15, 13.6, 1.15, 274.4, cpsTrimStoneMat, px, tz - 7.45);
    }
    for (const pz of [tz - 3.6, tz, tz + 3.6]) {
      addBox(cps, 1.15, 13.6, 1.15, 274.4, cpsTrimStoneMat, tx - 14.3, pz);
      addBox(cps, 1.15, 13.6, 1.15, 274.4, cpsTrimStoneMat, tx + 14.3, pz);
    }
    // Tall bronze-framed temple lantern grilles between limestone piers
    addBox(cps, 28.9, 1.1, 15.1, 286.6, cpsBronzeMat, tx, tz);
    // Deep overhanging Neo-Classical limestone dentil cornice & attic crown reaching EXACT 290.2m!
    addBox(cps, 30.6, 1.85, 16.8, 287.6, cpsTrimStoneMat, tx, tz);
    addParapetRim(cps, 29.2, 15.4, 289.45, 0.75, 1.05, cpsTrimStoneMat, tx, tz); // 289.45 + 0.75 = EXACT 290.2m!
    // 4 Corner classical bronze-topped stone finials on temple cornice
    for (const sx of [-14.4, 14.4]) {
      for (const sz of [-7.5, 7.5]) {
        addBox(cps, 1.5, 1.4, 1.5, 288.8, cpsTrimStoneMat, tx + sx, tz + sz);
      }
    }
  }

  // ==========================================================================
  // 4. DEUTSCHE BANK CENTER / TIME WARNER CENTER (10 Columbus Circle — BIN 1026318 — Exact 228.6m)
  //    SOM's Twin Sheer Blue-Silver Mirror-Glass Parallelogram Skyscrapers
  //    rising symmetrically from a Sweeping Curved Concave Circular Glass & Limestone
  //    Atrium Podium hugging Columbus Circle!
  //    Materials: 4 DC (mirror glass, honed limestone podium, steel mullions/roof, crown glow)
  // ==========================================================================
  {
    const dbc = placeAt(40.768476, -73.983098, -0.508135);
    dbc.name = "Deutsche_Bank_Center";
    dbc.userData = { heroBin: 1026318, heroName: "Deutsche Bank Center (Time Warner Center)" };

    const dbcTex = makeFacadeTexture({
      bg: "#8eb0cc",
      win: "#5b89b0",
      winDeep: "#2b4d6e",
      mullion: "#d0e0ee",
      sill: "#dce9f4",
      spandrelTint: "#4a6c8c",
      cols: 12,
      rows: 20,
      winW: 0.86,
      winH: 0.76,
      horizontalBands: true,
      glassVariance: 1.18,
      seedOffset: 94,
    });
    const dbcEm = makeFacadeTexture({
      lit: "#e8f3ff",
      cols: 12,
      rows: 20,
      winW: 0.86,
      winH: 0.76,
      isEmissive: true,
      seedOffset: 94,
    });
    const dbcPbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.86,
      winH: 0.76,
      matRough: 0.24,
      matMetal: 0.76,
      winRough: 0.06,
      winMetal: 0.68,
    });

    const dbcSteelMat = createPatinaMetalMaterial({
      color: 0xd8e2ec,
      roughness: 0.22,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.44,
      seed: 94.1,
      vertexColors: true,
    });
    const dbcLimestoneMat = createWeatheredStoneMaterial({
      color: 0xe6dccb,
      roughness: 0.76,
      metalness: 0.05,
      weathering: 0.46,
      blockW: 2.0,
      blockH: 0.85,
      seed: 94.2,
      vertexColors: true,
    });
    const dbcGlassMat = createImperfectGlassMaterial({
      color: 0xcbe4f8,
      map: dbcTex,
      roughnessMap: dbcPbr,
      metalnessMap: dbcPbr,
      emissive: 0xffeec4,
      emissiveMap: dbcEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.82,
      paneW: 22 / 12,
      paneH: 48 / 20,
      rollerWave: 1.14,
      iridescence: 0.44,
      metricTile: [22, 48],
      roofMat: dbcSteelMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 94.3,
      vertexColors: true,
    });
    const dbcCrownMat = createImperfectGlassMaterial({
      color: 0xeaf5ff,
      emissive: 0xc4e6ff,
      roughness: 0.08,
      metalness: 0.50,
      envMapIntensity: 1.66,
      paneW: 2.2,
      paneH: 3.4,
      rollerWave: 0.85,
      iridescence: 0.36,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.20,
      seed: 94.4,
      vertexColors: true,
    });

    // Exact fitted Columbus Circle arc center & radius from 65-vertex verified DoITT footprint!
    const ccCx = 109.97;
    const ccCz = -10.32;
    const ccR = 65.50;

    // 1. Exact DoITT Podium Polygon (-3.2m -> +38.0m) hugging Columbus Circle's concave arc!
    //    Inset concave backing wall by +0.75m (toward building interior) so curved glass & stone bands sit 100% inside DoITT!
    const podiumR = ccR + 0.75;
    const podiumPts = [
      [-53.9, -67.6],
      [ 32.4, -67.6],
      [ 49.0, -38.6],
      [ 45.2, -23.9],
      [ 38.4, -23.9],
      [ 38.4,   2.7],
      [ 45.8,   2.8],
    ];
    // Sample exact concave circular Columbus Circle arc from theta = -168.4° to -110.6°
    const southArcStart = (-168.39 * Math.PI) / 180;
    const southArcEnd = (-110.80 * Math.PI) / 180;
    const arcSegs = 20;
    for (let i = 1; i <= arcSegs; i++) {
      const a = southArcStart + (i / arcSegs) * (southArcEnd - southArcStart);
      podiumPts.push([ccCx + Math.cos(a) * podiumR, ccCz - Math.sin(a) * podiumR]);
    }
    podiumPts.push(
      [ 85.4,  54.6],
      [ 94.4,  56.0],
      [ 94.4,  59.2],
      [-53.8,  59.2]
    );
    addPolyExtrude(dbc, podiumPts, -3.2, 41.2, dbcLimestoneMat, true);
    addFoundationShapeApron(dbc, podiumPts, 0.22, 0, 0, -3.5, 0.05);

    // 2. SWEEPING CURVED CONCAVE CIRCULAR GLASS-AND-LIMESTONE ATRIUM FACADE (`addCurvedGlassWall`!)
    //    Outward normals point INWARD toward Columbus Circle (ccCx, ccCz) via negative thetaLength!
    //    2a. South Sweeping Concave Columbus Circle Wing (theta: -110.8° -> -168.4°, length ~66m!)
    const rWall = ccR + 0.35; // 0.40m proud of podium backing wall AND strictly inside DoITT boundary!
    addCurvedGlassWall(dbc, {
      yBot: 0.0,
      yTop: 38.2,
      heightSegs: 6,
      radialSegs: 26,
      cx: ccCx,
      cz: ccCz,
      rX: rWall,
      rZ: rWall,
      thetaStart: southArcEnd,
      thetaLength: southArcStart - southArcEnd, // negative -> normal faces INWARD toward Columbus Circle!
      mat: dbcGlassMat,
      tintColor: 0xd8ecfc,
      castShadow: true,
    });
    //    2b. North Curved Columbus Circle Wing (theta: +168.2° -> +156.2°)
    const northArcStart = (168.19 * Math.PI) / 180;
    const northArcEnd = (156.20 * Math.PI) / 180;
    addCurvedGlassWall(dbc, {
      yBot: 0.0,
      yTop: 38.2,
      heightSegs: 4,
      radialSegs: 10,
      cx: ccCx,
      cz: ccCz,
      rX: rWall,
      rZ: rWall,
      thetaStart: northArcStart,
      thetaLength: northArcEnd - northArcStart, // negative -> faces INWARD toward Columbus Circle!
      mat: dbcGlassMat,
      tintColor: 0xd8ecfc,
      castShadow: true,
    });
    //    Curved Warm-Limestone Horizontal Atrium Spandrel Ribbons & Crown Cornice hugging Columbus Circle!
    for (const [yb, yt, rOff] of [
      [13.4, 15.2, 0.16],
      [25.6, 27.4, 0.16],
      [37.2, 40.4, 0.08],
    ]) {
      addCurvedGlassWall(dbc, {
        yBot: yb,
        yTop: yt,
        heightSegs: 1,
        radialSegs: 26,
        cx: ccCx,
        cz: ccCz,
        rX: ccR + rOff,
        rZ: ccR + rOff,
        thetaStart: southArcEnd,
        thetaLength: southArcStart - southArcEnd,
        mat: dbcLimestoneMat,
        castShadow: false,
      });
      addCurvedGlassWall(dbc, {
        yBot: yb,
        yTop: yt,
        heightSegs: 1,
        radialSegs: 10,
        cx: ccCx,
        cz: ccCz,
        rX: ccR + rOff,
        rZ: ccR + rOff,
        thetaStart: northArcStart,
        thetaLength: northArcEnd - northArcStart,
        mat: dbcLimestoneMat,
        castShadow: false,
      });
    }
    //    Rhythmic Vertical Limestone Piers along the Concave Columbus Circle Curve!
    for (let i = 0; i <= 8; i++) {
      const a = southArcStart + (i / 8) * (southArcEnd - southArcStart);
      const px = ccCx + Math.cos(a) * (ccR + 0.50);
      const pz = ccCz - Math.sin(a) * (ccR + 0.50);
      addBox(dbc, 1.15, 39.2, 1.35, 0.0, dbcLimestoneMat, px, pz, a, true);
    }

    //    2c. GRAND CENTRAL COLUMBUS CIRCLE SUSPENDED CABLE-NET GLASS ATRIUM (z = -23.8..+2.6, y = 0..46m!)
    //        Recessed limestone backing sits at x = 38.4 so full 0..46m glass atrium & mullions are 100% exposed!
    addBox(dbc, 2.6, 48.4, 26.4, -2.4, dbcGlassMat, 39.8, -10.6, 0, true, 0xe4f4ff);
    addFoundationApron(dbc, 3.0, 26.6, 39.8, -10.6, -3.5, 0.05);
    addBox(dbc, 2.8,  2.2, 27.0, 44.8, dbcSteelMat, 40.0, -10.6, 0, true, 0x3b4550);
    // Crisp vertical cable-net tension steel mullions & horizontal wind-girts proud of glass face (xMax = 41.1)
    for (let az = -22.6; az <= 1.6; az += 3.0) {
      addBox(dbc, 0.28, 45.4, 0.22, 0.0, dbcSteelMat, 41.18, az, 0, false, 0xd8e2ec);
    }
    for (const ay of [12.0, 22.0, 32.0, 41.0]) {
      addBox(dbc, 0.26, 0.26, 26.4, ay, dbcSteelMat, 41.18, -10.6, 0, false, 0xd8e2ec);
    }

    //    2d. Grand Columbus Circle Atrium Glass Lobby Portal + Flanking Curved Plaza & Side Street Portals!
    addGrandRevolvingPortal(dbc, 41.12, -10.6, Math.PI * 0.5, 18.0, 11.4, {
      frameMat: dbcSteelMat,
      frameTint: 0x343e48,
      accentMat: dbcSteelMat,
      accentTint: 0xe0eaf4,
      surroundMat: dbcLimestoneMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.6,
      canopyY: 4.3,
    });
    // Secondary Curved South-East Columbus Circle Retail/Jazz Entrance facing radially toward Monument!
    const midSouthA = (southArcStart + southArcEnd) * 0.5;
    const sePx = ccCx + Math.cos(midSouthA) * (ccR - 0.4);
    const sePz = ccCz - Math.sin(midSouthA) * (ccR - 0.4);
    // Outward portal +Z direction points toward (ccCx - sePx, ccCz - sePz) = (-cos(a), +sin(a))
    const seRotY = Math.atan2(-Math.cos(midSouthA), Math.sin(midSouthA));
    addGrandRevolvingPortal(dbc, sePx, sePz, seRotY, 13.0, 9.2, {
      frameMat: dbcSteelMat,
      frameTint: 0x343e48,
      surroundMat: dbcLimestoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.95,
    });
    // W 58th St (+Z) & W 60th St (-Z) lobby portals
    addGrandRevolvingPortal(dbc, 10.0, 59.1, 0, 12.6, 8.8, {
      frameMat: dbcSteelMat,
      frameTint: 0x343e48,
      surroundMat: dbcLimestoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
    addGrandRevolvingPortal(dbc, -8.0, -67.5, Math.PI, 12.6, 8.8, {
      frameMat: dbcSteelMat,
      frameTint: 0x343e48,
      surroundMat: dbcLimestoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });

    // Western 9th Ave Jazz at Lincoln Center & Mandarin Podium Step-Ups (38m -> 54m)
    addBox(dbc, 42.0, 16.0, 118.0, 38.0, dbcGlassMat, -32.2, -4.2, 0, true, 0xbcd4ea);
    addParapetRim(dbc, 42.4, 118.4, 53.6, 1.4, 0.9, dbcSteelMat, -32.2, -4.2, 0xcad6e2);

    // 3. SOM'S TWIN SHEER BLUE-SILVER MIRROR-GLASS PARALLELOGRAM SKYSCRAPERS (EXACT 228.6m EACH!)
    //    Symmetrically mirrored across the central W 59th St Columbus Circle axis (z = -10.2m)!
    function buildParallelogramTwinTower(pts2D, towerSign) {
      // Main sheer mirror-glass parallelogram shaft (38m -> 214m)
      addPolyExtrude(dbc, pts2D, 38.0, 176.0, dbcGlassMat, true, 0xd4ecff);

      // Sleek recessed horizontal silver-steel mechanical wind-louver bands at 98m, 158m, 213m
      const cx = (pts2D[0][0] + pts2D[1][0] + pts2D[2][0] + pts2D[3][0]) * 0.25;
      const cz = (pts2D[0][1] + pts2D[1][1] + pts2D[2][1] + pts2D[3][1]) * 0.25;
      const expandPts = (scale) =>
        pts2D.map(([px, pz]) => [cx + (px - cx) * scale, cz + (pz - cz) * scale]);
      for (const my of [98.0, 158.0, 212.5]) {
        addPolyExtrude(dbc, expandPts(1.018), my, 3.0, dbcSteelMat, false, 0xc8d6e4);
      }

      // Vertical racing brushed-steel corner edge mullions framing all 4 razor-sharp parallelogram edges!
      for (const [px, pz] of pts2D) {
        addBox(dbc, 0.95, 190.4, 0.95, 38.0, dbcSteelMat, px, pz, 0, false, 0xe0eaf4);
      }
      // Rhythmic vertical silver-steel fins along the dramatic angled East (Columbus Circle) parallelogram face!
      for (let k = 1; k <= 4; k++) {
        const t = k / 5;
        const fx = pts2D[1][0] + (pts2D[2][0] - pts2D[1][0]) * t;
        const fz = pts2D[1][1] + (pts2D[2][1] - pts2D[1][1]) * t;
        addBox(dbc, 0.45, 190.0, 0.45, 38.0, dbcSteelMat, fx + 0.15, fz, 0, false, 0xd8e4f0);
      }

      // Luminous Recessed Parallelogram Sky-Lantern Crown (214.0m -> EXACT 228.6m!)
      const crownPts = expandPts(0.955);
      addPolyExtrude(dbc, crownPts, 214.0, 14.0, dbcCrownMat, true);
      // Crisp knife-edge brushed-steel top coping ring reaching EXACT 228.6m!
      addPolyExtrude(dbc, expandPts(0.975), 227.6, 1.0, dbcSteelMat, false, 0xeaf2fa);
      // Subtle inward crown architectural steel fin brace framing the Columbus Circle face
      const eMidX = (crownPts[1][0] + crownPts[2][0]) * 0.5;
      const eMidZ = (crownPts[1][1] + crownPts[2][1]) * 0.5;
      addBox(dbc, 0.55, 14.6, 0.55, 214.0, dbcSteelMat, eMidX, eMidZ, towerSign * 0.4, false, 0xeaf2fa);
    }

    // North Twin Parallelogram Tower (z = -28.0 .. -56.0, East edge angled along Broadway/North Circle!)
    buildParallelogramTwinTower(
      [
        [-32.0, -28.0],
        [ 15.5, -28.0],
        [ 29.5, -56.0],
        [-18.0, -56.0],
      ],
      -1
    );
    // South Twin Parallelogram Tower (z = +7.6 .. +35.6, exact symmetric mirror across W 59th St axis!)
    buildParallelogramTwinTower(
      [
        [-32.0,  7.6],
        [ 15.5,  7.6],
        [ 29.5, 35.6],
        [-18.0, 35.6],
      ],
      1
    );
  }

  // ==========================================================================
  // 5. THE PLAZA HOTEL (768 Fifth Ave & Central Park South — BIN 1035253 — Exact 85.0m)
  //    Henry Janeway Hardenbergh's 1907 French Renaissance Château at Grand Army Plaza:
  //    Rusticated White-Marble Base + White Glazed-Brick Body + Steep Verdigris-Copper
  //    Mansard Roof with Crisp White Stone Gable Dormers & Corner Turrets + Fifth Ave Canopy!
  //    Materials: 4 DC (white glazed brick, rusticated white marble, verdigris copper, gilded bronze)
  // ==========================================================================
  {
    const plz = placeAt(40.764456, -73.974449, -0.49104);
    plz.name = "The_Plaza_Hotel";
    plz.userData = { heroBin: 1035253, heroName: "The Plaza Hotel" };

    const plzTex = makeFacadeTexture({
      bg: "#f5f1e8",
      win: "#28394a",
      winDeep: "#141f2a",
      mullion: "#e2d8c5",
      sill: "#ffffff",
      cols: 10,
      rows: 14,
      winW: 0.54,
      winH: 0.64,
      arched: "semicircular",
      horizontalBands: true,
      glassVariance: 0.92,
      rainStreaks: 0.30,
      seedOffset: 95,
    });
    const plzEm = makeFacadeTexture({
      lit: "#ffe29c",
      cols: 10,
      rows: 14,
      winW: 0.54,
      winH: 0.64,
      arched: "semicircular",
      isEmissive: true,
      seedOffset: 95,
    });
    const plzPbr = makeFacadePbrMap({
      cols: 10,
      rows: 14,
      winW: 0.54,
      winH: 0.64,
      arched: true,
      matRough: 0.66,
      matMetal: 0.04,
      winRough: 0.09,
      winMetal: 0.54,
    });

    const plzCopperMat = createPatinaMetalMaterial({
      color: 0x52a68e,
      roughness: 0.42,
      metalness: 0.38,
      patina: 0.88,
      patinaColor: 0x429c82,
      envMapIntensity: 0.96,
      seed: 95.1,
      vertexColors: true,
    });
    const plzMarbleMat = createWeatheredStoneMaterial({
      color: 0xf7f4ed,
      roughness: 0.72,
      metalness: 0.04,
      weathering: 0.38,
      blockW: 1.6,
      blockH: 0.65,
      seed: 95.2,
      vertexColors: true,
    });
    const plzBrickMat = createWeatheredStoneMaterial({
      color: 0xf9f6ef,
      map: plzTex,
      roughnessMap: plzPbr,
      metalnessMap: plzPbr,
      emissive: 0xffdf96,
      emissiveMap: plzEm,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.34,
      metricTile: [18, 32],
      roofMat: plzCopperMat,
      nightEmissives,
      baseIntensity: 1.20,
      seed: 95.3,
      vertexColors: true,
    });
    const plzBronzeMat = createPatinaMetalMaterial({
      color: 0xdcb25a,
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.02,
      envMapIntensity: 1.44,
      seed: 95.4,
      vertexColors: true,
    });

    // 1. Exact DoITT Footprint Rusticated White Vermont Marble 3-Story Base (-2.8m -> 15.2m)
    const plazaFootprint = [
      [-48.1,  28.1],
      [-48.1,  -0.8],
      [-33.8,  -0.8],
      [-33.8, -21.3],
      [-36.2, -21.3],
      [-36.2, -33.6],
      [ 38.9, -33.6],
      [ 41.6, -30.4],
      [ 41.6,  29.5],
      [ 38.9,  31.2],
      [-42.6,  31.2],
      [-42.6,  28.1],
    ];
    addPolyExtrude(plz, plazaFootprint, -2.8, 18.0, plzMarbleMat, true);
    addFoundationShapeApron(plz, plazaFootprint, 0.24, 0, 0, -3.0, 0.05);

    // Rusticated marble 3rd-floor classical balustrade cornice strictly following exact DoITT footprint (0 NW notch clip!)
    addPolyExtrude(plz, plazaFootprint, 14.3, 1.55, plzMarbleMat, true, null, { bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.24, bevelSegments: 1 });
    // Street-facing dark-bronze balcony railings along Fifth Ave (+X), Central Park South (-Z), and W 58th St (+Z)
    addBox(plz,  0.42, 0.65, 60.0, 15.85, plzBronzeMat,  41.55,  -0.5, 0, false, 0x4c3f30);
    addBox(plz, 74.8,  0.65, 0.42, 15.85, plzBronzeMat,   1.35, -33.55, 0, false, 0x4c3f30);
    addBox(plz, 81.2,  0.65, 0.42, 15.85, plzBronzeMat,  -1.85,  31.15, 0, false, 0x4c3f30);
    // Historic interior Palm Court grand skylight volume rising cleanly in central courtyard (15m -> 22m)
    addBox(plz, 48.0, 6.8, 23.0, 15.2, plzMarbleMat, -9.0, 0.0);

    // 2. Gleaming White Glazed-Brick Château Body (15.2m -> 59.0m, U-shaped around Palm Court!)
    //    East Grand Army Plaza / Fifth Ave Wing (x = +15.0..+40.8, z = -30.2..+29.4)
    addBox(plz, 25.8, 43.8, 59.6, 15.2, plzBrickMat,  27.9, -0.4);
    //    North Central Park South Wing (strictly inside West DoITT step x = -33.8 for z > -21.3!)
    addBox(plz, 72.4, 43.8, 21.4, 15.2, plzBrickMat,   2.4, -22.5);
    //    NW CPS step bay (x = -36.0..-33.6, z = -33.2..-21.5)
    addBox(plz,  2.6, 43.8, 11.7, 15.2, plzBrickMat, -34.7, -27.35);
    //    South W 58th Street Wing (x = -42.2..+38.6, z = +11.8..+30.8)
    addBox(plz, 80.8, 43.8, 19.0, 15.2, plzBrickMat,  -1.8,  21.3);
    //    West Annex Wing (x = -47.8..-33.8, z = -0.6..+27.8)
    addBox(plz, 14.0, 41.2, 28.4, 15.2, plzBrickMat, -40.8,  13.6);

    // Rhythmic Projecting French Renaissance Bay Pavilions & White Marble Quoins along Fifth Ave & CPS!
    for (const pz of [-22.2, 0.0, 22.0]) {
      const bw = pz === 0 ? 18.0 : 12.2;
      addBox(plz, 1.9, 43.8, bw, 15.2, plzBrickMat, 40.65, pz);
      addBox(plz, 2.3, 43.8, 1.25, 15.2, plzMarbleMat, 40.75, pz - bw * 0.5);
      addBox(plz, 2.3, 43.8, 1.25, 15.2, plzMarbleMat, 40.75, pz + bw * 0.5);
    }
    for (const px of [-25.5, 0.0, 25.5]) {
      addBox(plz, 13.8, 43.8, 1.4, 15.2, plzBrickMat, px, -33.1);
      addBox(plz, 13.8, 43.8, 1.4, 15.2, plzBrickMat, px,  30.7);
    }

    // Ornate 15th-Floor Projecting Marble Balcony Loggia & Grand Attic Balustrade Cornice (54m -> 60m)
    addBox(plz, 26.8, 1.5, 60.4, 54.0, plzMarbleMat,  27.9,  -0.4);
    addBox(plz, 72.8, 1.5, 22.2, 54.0, plzMarbleMat,   2.4, -22.5);
    addBox(plz, 81.4, 1.5, 19.8, 54.0, plzMarbleMat,  -1.8,  21.3);
    addBox(plz, 27.2, 2.0, 61.0, 58.2, plzMarbleMat,  27.9,  -0.4);
    addBox(plz, 73.2, 2.0, 22.6, 58.2, plzMarbleMat,   2.4, -22.5);
    addBox(plz, 81.8, 2.0, 20.2, 58.2, plzMarbleMat,  -1.8,  21.3);

    // 3. ICONIC STEEP VERDIGRIS-PATINATED GREEN COPPER MANSARD ROOF (59.5m -> EXACT 85.0m!)
    function addMansardSection(xMin, xMax, zMin, zMax, yBot, yTop, inset) {
      const bot = [
        [xMin, yBot, zMin],
        [xMin, yBot, zMax],
        [xMax, yBot, zMax],
        [xMax, yBot, zMin],
      ];
      const top = [
        [xMin + inset, yTop, zMin + inset],
        [xMin + inset, yTop, zMax - inset],
        [xMax - inset, yTop, zMax - inset],
        [xMax - inset, yTop, zMin + inset],
      ];
      addLoftedPrism(plz, bot, top, plzCopperMat, true, null, true);
      // Gilded-bronze château ridge cresting crowning the mansard peak
      addParapetRim(
        plz,
        Math.max(1.2, (xMax - xMin) - inset * 2 + 0.3),
        Math.max(1.2, (zMax - zMin) - inset * 2 + 0.3),
        yTop - 0.1,
        0.65,
        0.32,
        plzBronzeMat,
        (xMin + xMax) * 0.5,
        (zMin + zMax) * 0.5
      );
    }

    // Main U-wing steep green-copper mansard roofs (59.5m -> 80.5m)
    addMansardSection( 15.8, 40.6, -29.8,  29.2, 59.5, 80.5, 4.8); // East Fifth Ave Mansard
    addMansardSection(-33.6, 38.2, -32.8, -12.4, 59.5, 80.5, 4.6); // North Central Park South Mansard
    addMansardSection(-41.6, 38.2,  12.4,  30.4, 59.5, 80.5, 4.4); // South W 58th St Mansard
    // Elevated Grand Corner & Central Château Pavilion Mansard Peaks reaching EXACT 85.0m!
    addMansardSection( 17.5, 39.2, -31.8, -17.0, 60.0, 84.4, 5.2); // NE Grand Army Plaza Pavilion
    addMansardSection( 17.5, 39.2,  16.8,  30.4, 60.0, 84.4, 5.2); // SE Grand Army Plaza Pavilion
    addMansardSection(-33.6, -17.0, -32.4, -18.0, 60.0, 84.2, 5.0); // NW CPS Pavilion
    addMansardSection( 23.0, 40.8,  -9.0,   9.0, 60.0, 83.2, 4.8); // Central Fifth Ave Grand Pavilion

    // 4. TWIN ICONIC GRAND ARMY PLAZA CONICAL GREEN-COPPER CORNER CHÂTEAU TURRETS!
    for (const tz of [-28.2, 27.6]) {
      const tx = 37.8;
      // Cylindrical white Vermont marble corner turret bay rising up through the mansard!
      addCyl(plz, 3.5, 3.7, 52.0, 16, 15.2, plzMarbleMat, tx, tz);
      addCyl(plz, 3.9, 3.9,  1.4, 16, 66.2, plzMarbleMat, tx, tz); // Turret cornice collar
      // Steep pointed verdigris-copper conical turret spire (67.6m -> 82.8m) + gilded finial (85.0m)!
      const spire = new THREE.Mesh(new THREE.ConeGeometry(3.85, 15.2, 16), plzCopperMat);
      spire.position.set(tx, 67.6 + 7.6, tz);
      spire.castShadow = true;
      plz.add(spire);
      addCyl(plz, 0.14, 0.42, 2.2, 8, 82.8, plzBronzeMat, tx, tz, false); // Exact 85.0m turret finial!
    }

    // 5. CRISP WHITE STONE FRENCH RENAISSANCE GABLE DORMERS punctuating ALL mansard faces!
    function addStoneGableDormer(x, z, rotY, yBot, scale = 1.0) {
      const dg = new THREE.Group();
      dg.position.set(x, yBot, z);
      dg.rotation.y = rotY;
      plz.add(dg);
      const dw = 2.8 * scale;
      const dh = 4.6 * scale;
      const dd = 2.6 * scale;
      // Carved white marble dormer cheeks & lintel
      addBox(dg, dw, dh, dd, 0, plzMarbleMat, 0, 0, 0, false);
      // Recessed dark window glass inside dormer opening
      addBox(dg, dw * 0.56, dh * 0.68, 0.25, dh * 0.12, plzBronzeMat, 0, dd * 0.48, 0, false, 0x1b2734);
      // Warm dormer glow strip
      addTintedBox(dg, dw * 0.48, dh * 0.58, 0.12, dh * 0.16, sharedWarmLobbyMat, 0, dd * 0.54, null, false);
      // Crisp triangular Renaissance stone pediment gable + gilded finial!
      const gable = new THREE.Mesh(new THREE.ConeGeometry(dw * 0.78, 2.2 * scale, 4), plzMarbleMat);
      gable.rotation.y = Math.PI * 0.25;
      gable.position.set(0, dh + 1.05 * scale, 0);
      dg.add(gable);
      addBox(dg, 0.26, 0.9 * scale, 0.26, dh + 2.0 * scale, plzBronzeMat, 0, 0, 0, false);
    }

    // Fifth Avenue (+X) double-tier stone gable dormers
    for (const dz of [-22, -14, -6, 0, 6, 14, 22]) {
      addStoneGableDormer(39.6, dz, Math.PI * 0.5, 60.2, 1.05);
      if (Math.abs(dz) !== 14) addStoneGableDormer(37.4, dz, Math.PI * 0.5, 70.2, 0.78);
    }
    // Central Park South (-Z) double-tier stone gable dormers
    for (const dx of [-28, -19, -10, 0, 10, 19, 28]) {
      addStoneGableDormer(dx, -31.8, Math.PI, 60.2, 1.05);
      if (Math.abs(dx) <= 20) addStoneGableDormer(dx, -29.6, Math.PI, 70.2, 0.78);
    }
    // W 58th Street (+Z) stone gable dormers
    for (const dx of [-32, -22, -12, -2, 8, 18, 28]) {
      addStoneGableDormer(dx, 29.4, 0, 60.2, 1.0);
    }

    // 6. FIFTH AVENUE GRAND GOLDEN-GLASS CANOPY ENTRANCE & CENTRAL PARK SOUTH PORTAL!
    addGrandRevolvingPortal(plz, 41.55, 0.0, Math.PI * 0.5, 16.6, 10.2, {
      frameMat: plzBronzeMat,
      accentMat: plzBronzeMat,
      accentTint: 0xf4cf72,
      surroundMat: plzMarbleMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.8,
      canopyY: 4.35,
    });
    // Iconic backlit amber-gold arched glass awning skylight crowning the Fifth Ave Plaza canopy!
    addTintedBox(plz, 3.6, 0.55, 15.8, 4.95, sharedWarmLobbyMat, 44.2, 0.0, 0xffd67a, false);
    addBox(plz, 3.9, 0.25, 16.4, 5.45, plzBronzeMat, 44.2, 0.0, 0, false);

    // Central Park South Grand Hotel Portal (facing Central Park -Z)
    addGrandRevolvingPortal(plz, 1.5, -33.55, Math.PI, 12.8, 8.8, {
      frameMat: plzBronzeMat,
      frameTint: 0x5c4728,
      accentMat: plzBronzeMat,
      surroundMat: plzMarbleMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.1,
      canopyY: 4.05,
    });
  }

  // ==========================================================================
  // 6A. CITYSPIRE CENTER (150 West 56th St — BIN 1076177 — Exact 248.1m)
  //     Helmut Jahn's Postmodern Octagonal Limestone-and-Glass Tower topped by
  //     a Glowing Green-Copper-and-Glass Octagonal Dome!
  //     Materials: 3 DC (limestone/glass facade, patinated copper/trim, dome glow)
  // ==========================================================================
  {
    const cs = placeAt(40.764244, -73.979745, -0.507723);
    cs.name = "CitySpire_Center";
    cs.userData = { heroBin: 1076177, heroName: "CitySpire Center" };

    const csTex = makeFacadeTexture({
      bg: "#dcd4c6",
      win: "#355368",
      winDeep: "#1b2e3d",
      mullion: "#c8bfb0",
      sill: "#eee7da",
      spandrelTint: "#cec5b6",
      cols: 10,
      rows: 18,
      winW: 0.72,
      winH: 0.60,
      horizontalRibbon: false,
      horizontalBands: true,
      verticalRibs: true,
      ribWidth: 0.12,
      glassVariance: 1.08,
      seedOffset: 96,
    });
    const csEm = makeFacadeTexture({
      lit: "#ffe7b0",
      cols: 10,
      rows: 18,
      winW: 0.72,
      winH: 0.60,
      isEmissive: true,
      seedOffset: 96,
    });
    const csPbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.72,
      winH: 0.60,
      matRough: 0.76,
      matMetal: 0.05,
      winRough: 0.09,
      winMetal: 0.58,
    });

    const csCopperTrimMat = createPatinaMetalMaterial({
      color: 0x58ac94,
      roughness: 0.38,
      metalness: 0.44,
      patina: 0.76,
      patinaColor: 0x459e84,
      envMapIntensity: 1.04,
      seed: 96.1,
      vertexColors: true,
    });
    const csTowerMat = createWeatheredStoneMaterial({
      color: 0xe6dfd0,
      map: csTex,
      roughnessMap: csPbr,
      metalnessMap: csPbr,
      emissive: 0xffe4a4,
      emissiveMap: csEm,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.50,
      metricTile: [16, 36],
      roofMat: csCopperTrimMat,
      nightEmissives,
      baseIntensity: 1.18,
      seed: 96.2,
      vertexColors: true,
    });
    const csDomeGlowMat = createImperfectGlassMaterial({
      color: 0x9de6d0,
      emissive: 0x7ef2c8,
      roughness: 0.10,
      metalness: 0.44,
      envMapIntensity: 1.56,
      paneW: 1.8,
      paneH: 2.6,
      rollerWave: 0.85,
      iridescence: 0.42,
      nightEmissives,
      dayBase: 0.24,
      baseIntensity: 2.45,
      seed: 96.3,
      vertexColors: true,
    });

    // 1. Exact Multi-Zone Through-Block Podium & Foundation Aprons (strictly inside 22-pt DoITT!)
    //    North main block:  x = [-36.6, +31.0], z = [-17.6, +5.6]
    //    Central-East step: x = [-21.6, +31.0], z = [+5.6, +12.0]
    //    South 55th St bay: x = [+8.8, +16.2], z = [+12.0, +42.4]
    addBox(cs, 67.6, 26.4, 23.2, -2.4, csTowerMat, -2.8,  -6.0);
    addBox(cs, 52.6, 26.4,  6.4, -2.4, csTowerMat,  4.7,   8.8);
    addBox(cs,  7.4, 20.4, 30.4, -2.4, csTowerMat, 12.5,  27.2);

    addFoundationApron(cs, 67.6, 23.2, -2.8, -6.0, -2.6, 0.05);
    addFoundationApron(cs, 52.6,  6.4,  4.7,  8.8, -2.6, 0.05);
    addFoundationApron(cs,  7.4, 30.4, 12.5, 27.2, -2.6, 0.05);

    // W 56th St Grand Postmodern Entrance Portal & W 55th St South Through-Block Portal
    addGrandRevolvingPortal(cs, 7.4, -17.55, Math.PI, 13.8, 9.4, {
      frameMat: csCopperTrimMat,
      frameTint: 0x3b4844,
      accentMat: csCopperTrimMat,
      accentTint: 0x62b098,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xe6dfd0,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.05,
    });
    addGrandRevolvingPortal(cs, 12.5, 42.35, 0, 6.8, 7.4, {
      frameMat: csCopperTrimMat,
      frameTint: 0x3b4844,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xe6dfd0,
      style: "modern",
      revolvingCount: 1,
      canopyDepth: 2.3,
      canopyY: 3.65,
    });

    // 2. Flanking Stepped Symmetrical East-West Slab Wings Clasping the Central Octagon!
    //    Strictly respects the SW DoITT notch (x < -21.9m ends at z = +5.8m) -> ZERO neighbor clip!
    addBox(cs, 52.4,  68.0, 19.6,  24.0, csTowerMat,   4.6, -0.9); // 24 -> 92m main E-W slab (x = -21.6..+30.8)
    addBox(cs,  4.4,  68.0, 16.0,  24.0, csTowerMat, -23.8, -2.5); // 24 -> 92m west wing inside NW lobe (z = -10.5..+5.5)
    addBox(cs, 51.4,  60.0, 16.4,  92.0, csTowerMat,   4.6, -0.9); // 92 -> 152m (x = -21.1..+30.3)
    addBox(cs, 46.2,  50.0, 13.4, 152.0, csTowerMat,   6.2, -0.9); // 152 -> 202m (x = -16.9..+29.3)

    // 3. CENTRAL OCTAGONAL LIMESTONE-AND-GLASS TOWER (cx = +7.4, cz = -1.2, R = 12.8m, 24m -> 228.0m!)
    const ocx = 7.4;
    const ocz = -1.2;
    const octR = 12.8;
    const octBase2D = makeOctagonRing(ocx, ocz, octR, 0).map(([x, , z]) => [x, z]);
    addPolyExtrude(cs, octBase2D, 24.0, 204.0, csTowerMat, true);

    // Crisp horizontal Postmodern setback collar bands at 92m, 152m, 202m, 227m
    for (const [cy, cr] of [
      [ 91.5, octR + 0.55],
      [151.5, octR + 0.55],
      [201.5, octR + 0.55],
      [227.2, octR + 0.65],
    ]) {
      const ring2D = makeOctagonRing(ocx, ocz, cr, 0).map(([x, , z]) => [x, z]);
      addPolyExtrude(cs, ring2D, cy, 1.4, csCopperTrimMat, false, 0xd8d0c0);
    }

    // 4. ICONIC GLOWING GREEN-COPPER-AND-GLASS OCTAGONAL DOME CROWN (228.0m -> EXACT 248.1m!)
    //    4a. Stepped Octagonal Crown Arcade Drum (228.0 -> 235.0m, R = 10.5m) with glowing arched crown gallery
    const drum2D = makeOctagonRing(ocx, ocz, 10.5, 0).map(([x, , z]) => [x, z]);
    addPolyExtrude(cs, drum2D, 228.0, 7.0, csTowerMat, true);
    const glowDrum2D = makeOctagonRing(ocx, ocz, 9.6, 0).map(([x, , z]) => [x, z]);
    addPolyExtrude(cs, glowDrum2D, 234.6, 3.6, csDomeGlowMat, false);
    // 8 crisp patinated copper arcade piers framing the glowing upper drum windows!
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      addBox(cs, 0.85, 4.2, 0.85, 234.4, csCopperTrimMat, ocx + Math.cos(a) * 9.8, ocz - Math.sin(a) * 9.8, -a, false);
    }
    // Patinated green-copper dome base cornice ring (238.0 -> 239.0m)
    const corn2D = makeOctagonRing(ocx, ocz, 9.4, 0).map(([x, , z]) => [x, z]);
    addPolyExtrude(cs, corn2D, 238.0, 1.0, csCopperTrimMat, true);

    //    4b. Curved 4-Tier Glowing Octagonal Glass Dome (238.8m -> 246.4m) + 8 Curved Verdigris Copper Ribs!
    const domeTiers = [
      [238.8, 8.6],
      [241.0, 7.6],
      [243.1, 5.8],
      [244.9, 3.5],
      [246.4, 1.1],
    ];
    for (let t = 0; t < domeTiers.length - 1; t++) {
      const [y0, r0] = domeTiers[t];
      const [y1, r1] = domeTiers[t + 1];
      const ring0 = makeOctagonRing(ocx, ocz, r0, y0);
      const ring1 = makeOctagonRing(ocx, ocz, r1, y1);
      addLoftedPrism(cs, ring0, ring1, csDomeGlowMat, true, null, t === domeTiers.length - 2);
      // 8 sculpted curved verdigris-copper dome ribs climbing every octagonal arris!
      for (let i = 0; i < 8; i++) {
        const p0 = [ring0[i][0] + (ring0[i][0] - ocx) * 0.03, y0, ring0[i][2] + (ring0[i][2] - ocz) * 0.03];
        const p1 = [ring1[i][0] + (ring1[i][0] - ocx) * 0.03, y1, ring1[i][2] + (ring1[i][2] - ocz) * 0.03];
        addRibStrut(cs, p0, p1, 0.52, 0.52, csCopperTrimMat, false);
      }
    }
    //    4c. Green-Copper Octagonal Lantern Finial reaching EXACT 248.1m!
    addCyl(cs, 0.22, 1.15, 1.7, 8, 246.4, csCopperTrimMat, ocx, ocz, false); // 246.4 + 1.7 = EXACT 248.1m!
  }

  // ==========================================================================
  // 6B. CARNEGIE HALL TOWER (152 West 57th St — BIN 1084455 — Exact 230.7m)
  //     César Pelli's Ultra-Slender Warm Orange-Terracotta & Cream Horizontally-Striped
  //     Brick Tower topped by a Crisp Dark-Steel Open Cantilevered Pergola Cornice!
  //     Materials: 3 DC (striped brick facade, cream precast stone trim, dark pergola steel)
  // ==========================================================================
  {
    const cht = placeAt(40.764866, -73.979590, -0.508941);
    cht.name = "Carnegie_Hall_Tower";
    cht.userData = { heroBin: 1084455, heroName: "Carnegie Hall Tower" };

    const chtTex = makeCarnegieStripedBrickTexture({ isEmissive: false });
    const chtEm = makeCarnegieStripedBrickTexture({ isEmissive: true });
    const chtPbr = makeFacadePbrMap({
      cols: 8,
      rows: 16,
      winW: 0.60,
      winH: 0.54,
      matRough: 0.80,
      matMetal: 0.04,
      winRough: 0.09,
      winMetal: 0.56,
    });

    const chtPergolaMat = createPatinaMetalMaterial({
      color: 0x263330,
      roughness: 0.30,
      metalness: 0.82,
      patina: 0.16,
      patinaColor: 0x3b6856,
      envMapIntensity: 1.32,
      seed: 97.1,
      vertexColors: true,
    });
    const chtBrickMat = createWeatheredStoneMaterial({
      color: 0xf4e4d6,
      map: chtTex,
      roughnessMap: chtPbr,
      metalnessMap: chtPbr,
      emissive: 0xffe09c,
      emissiveMap: chtEm,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.48,
      blockW: 0.65,
      blockH: 0.25,
      metricTile: [16, 36],
      roofMat: chtPergolaMat,
      nightEmissives,
      baseIntensity: 1.20,
      seed: 97.2,
      vertexColors: true,
    });
    const chtTrimMat = createWeatheredStoneMaterial({
      color: 0xeee1c9,
      roughness: 0.76,
      metalness: 0.04,
      weathering: 0.44,
      blockW: 1.5,
      blockH: 0.55,
      seed: 97.3,
      vertexColors: true,
    });

    // 1. Ultra-Slender Through-Block DoITT Base (strictly inside x in [-8.3, +8.3], z in [-30.7, +30.7]!)
    addFoundationApron(cht, 16.2, 61.0, 0.0, 0.0, -2.6, 0.05);
    // North W 57th St 6-story Carnegie-Hall-datum base (-30.5..-22.6, -2.4..26.0m)
    addBox(cht, 16.0, 28.4, 7.9, -2.4, chtBrickMat, 0.0, -26.55);
    addBox(cht, 16.3,  1.2, 8.2, 25.4, chtTrimMat,  0.0, -26.55);
    // South W 56th St stepped rear wings (+22.0..+26.8 -> 50m; +26.8..+30.4 -> 25m)
    addBox(cht, 16.0, 52.4, 4.8, -2.4, chtBrickMat, 0.0,  24.4);
    addBox(cht, 16.3,  1.2, 5.1, 49.4, chtTrimMat,  0.0,  24.4);
    addBox(cht, 14.8, 27.4, 3.6, -2.4, chtBrickMat, -0.6, 28.6);
    addBox(cht, 15.0,  1.2, 3.8, 24.4, chtTrimMat,  -0.6, 28.6);

    // W 57th St Grand Romanesque-Postmodern Portal (facing North -Z) & W 56th St South Portal (+Z)
    addGrandRevolvingPortal(cht, 0.0, -30.5, Math.PI, 10.6, 8.6, {
      frameMat: chtPergolaMat,
      accentMat: chtPergolaMat,
      accentTint: 0x4f7864,
      surroundMat: chtTrimMat,
      surroundTint: 0xd9a276,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.95,
    });
    addGrandRevolvingPortal(cht, 0.0, 30.5, 0, 9.2, 7.6, {
      frameMat: chtPergolaMat,
      surroundMat: chtTrimMat,
      style: "deco",
      revolvingCount: 1,
      canopyDepth: 2.4,
      canopyY: 3.75,
    });

    // 2. Ultra-Slender Interlocked Warm Orange-Terracotta & Cream Striped Brick Shaft!
    //    Main 57th St Primary Tower Slab: x = [-8.1, +8.1] (16.2m wide!), z = [-22.8, +11.6] (34.4m deep) -> 223.8m!
    addBox(cht, 16.2, 226.2, 34.4, -2.4, chtBrickMat, 0.0, -5.6);
    //    South Interlocked Companion Shaft: x = [-7.8, +7.8], z = [+11.6, +22.2] -> 186.0m!
    addBox(cht, 15.6, 188.4, 10.6, -2.4, chtBrickMat, 0.0, 16.9);
    addBox(cht, 16.2,   1.5, 11.2, 185.2, chtTrimMat, 0.0, 16.9);

    // Crisp 3D Cream-Precast Limestone & Terracotta Horizontal Polychrome Striping Bands up the Tower!
    for (const sy of [26, 56, 86, 118, 150, 184, 210, 222.4]) {
      const dSpan = sy <= 184 ? 45.4 : 34.8;
      const zMid = sy <= 184 ? -0.3 : -5.6;
      addBox(cht, 16.8, 1.35, dSpan, sy, chtTrimMat, 0.0, zMid, 0, false, 0xefe2c9);
      addBox(cht, 16.9, 0.42, dSpan + 0.1, sy - 0.45, chtPergolaMat, 0.0, zMid, 0, false, 0x345246);
    }
    // Subtle corner cream-limestone vertical quoins framing the slender 16.2m shaft
    for (const sx of [-7.95, 7.95]) {
      for (const sz of [-22.65, 11.45]) {
        addBox(cht, 0.55, 223.8, 0.55, 0.0, chtTrimMat, sx, sz, 0, false, 0xd99e74);
      }
    }

    // 3. ICONIC CRISP DARK-STEEL OPEN CANTILEVERED PERGOLA CORNICE (223.8m -> EXACT 230.7m!)
    const pCz = -5.6;
    // Recessed attic mechanical penthouse tucked neatly beneath the open pergola (223.8 -> 228.8m)
    addBox(cht, 11.2, 5.0, 26.2, 223.8, chtTrimMat, 0.0, pCz, 0, true, 0xd8a882);
    // Warm recessed architectural crown wash beneath the steel trellis
    addTintedBox(cht, 11.6, 0.35, 26.6, 228.6, sharedWarmLobbyMat, 0.0, pCz, 0xffd98a, false);

    // Open Cantilevered Dark-Steel Pergola Cornice Trellis projecting boldly outward at 229.6m -> EXACT 230.7m!
    const pergW = 18.2; // +1.0m crisp overhang beyond each side of the 16.2m shaft!
    const pergD = 36.8; // +1.2m crisp overhang north & south!
    const pergY = 229.65;
    const pergH = 1.05; // 229.65 + 1.05 = EXACT 230.7m!

    // Perimeter open steel pergola fascia frame (4 open rim beams)
    addParapetRim(cht, pergW, pergD, pergY, pergH, 0.62, chtPergolaMat, 0.0, pCz);
    // Inner secondary steel frame ring
    addParapetRim(cht, pergW - 2.6, pergD - 2.6, pergY + 0.15, 0.65, 0.42, chtPergolaMat, 0.0, pCz);
    // Rhythmic open steel pergola cross-rafters spanning E-W across the open sky trellis!
    for (let rz = pCz - pergD * 0.5 + 2.2; rz <= pCz + pergD * 0.5 - 2.0; rz += 2.8) {
      addBox(cht, pergW - 0.5, 0.48, 0.34, pergY + 0.38, chtPergolaMat, 0.0, rz, 0, true);
    }
    // Longitudinal twin spine purlins tying the open trellis together
    for (const lx of [-4.6, 0.0, 4.6]) {
      addBox(cht, 0.36, 0.52, pergD - 0.5, pergY + 0.35, chtPergolaMat, lx, pCz, 0, false);
    }
    // Crisp Angled Dark-Steel Cantilever Support Brackets carrying the overhanging pergola cornice!
    for (const sz of [-22.6, -15.6, -8.6, -1.6, 5.4, 11.4]) {
      for (const side of [-1, 1]) {
        addRibStrut(
          cht,
          [side * 7.9, 224.2, sz],
          [side * (pergW * 0.5 - 0.2), pergY + 0.15, sz],
          0.42,
          0.42,
          chtPergolaMat,
          true
        );
      }
    }
    for (const sx of [-5.2, 0.0, 5.2]) {
      for (const endSign of [-1, 1]) {
        addRibStrut(
          cht,
          [sx, 224.2, pCz + endSign * 17.0],
          [sx, pergY + 0.15, pCz + endSign * (pergD * 0.5 - 0.2)],
          0.42,
          0.42,
          chtPergolaMat,
          true
        );
      }
    }
  }
}
