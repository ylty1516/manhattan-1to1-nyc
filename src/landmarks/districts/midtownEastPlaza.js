import * as THREE from "three";
import {
  makeFacadeTexture,
  makeFacadePbrMap,
  createImperfectGlassMaterial,
  createWeatheredStoneMaterial,
  createPatinaMetalMaterial,
} from "../landmarkKit.js";

// ============================================================================
// DISTRICT 8: MIDTOWN EAST, MADISON, 57TH ST & RADIO CITY (6 WORLD-FAMOUS ICONS)
//   1. 550 Madison Avenue (AT&T / Sony Building, BIN 1035769, 197.2m)
//   2. Lipstick Building (885 Third Ave, BIN 1038549 + East Annex 1085111, 138.1m)
//   3. General Electric Building (570 Lexington Ave, BIN 1036459, 195.1m)
//   4. General Motors Building (767 Fifth Ave, BIN 1036082, 214.9m)
//      + Apple Fifth Avenue Glass Cube (Exact verified plaza coords, 9.8m)
//   5. Solow Building (9 W 57th St, BIN 1035071, 210.0m) + Giant Vermilion "9"
//   6. Radio City Music Hall (1260 6th Ave, BIN 1083862, 35.1m)
//      & 383 Madison Avenue (BIN 1035404, 230.1m)
//
// Strictly verified against DoITT Manhattan footprints (`new_landmarks_verified.json`),
// +0.44m sidewalk grounding, -2.4m granite foundation aprons, <= 4 DC per landmark,
// and <= 30 DC total for District 8!
// ============================================================================

function makeHeadlessFallbackTex(rgba = [200, 120, 100, 255]) {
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
 * Generates an exact CCW regular-or-chamfered polygon in local XZ (`+X` right, `-Z` north)
 * so `addPolyExtrude` produces outward-facing normals on every side wall.
 */
function makeOctagonPts(radius, phaseRad = Math.PI / 8, scaleX = 1.0, scaleZ = 1.0, cx = 0, cz = 0) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = phaseRad + (i / 8) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * radius * scaleX, cz - Math.sin(a) * radius * scaleZ]);
  }
  return pts;
}

/**
 * Generates a chamfered rectangle in local XZ (CCW looking from +Y).
 */
function makeChamferRectPts(w, d, chamfer, cx = 0, cz = 0) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const c = Math.min(chamfer, hw * 0.45, hd * 0.45);
  return [
    [cx - hw + c, cz + hd],
    [cx + hw - c, cz + hd],
    [cx + hw, cz + hd - c],
    [cx + hw, cz - hd + c],
    [cx + hw - c, cz - hd],
    [cx - hw + c, cz - hd],
    [cx - hw, cz - hd + c],
    [cx - hw, cz + hd - c],
  ];
}

/**
 * Procedural 1024x512 Radio City Music Hall Art Deco Neon Marquee & Vertical Blade Sign Atlas
 * (Headless-safe; zero external images!).
 *   - Left full-height strip (u in [0.012..0.164], v in [0.02..0.98]): Towering upright vertically-stacked
 *     ruby-red & warm-gold Art Deco neon "R A D I O · C I T Y" blade sign (488px tall!)
 *   - Top-right (u in [0.18..0.99], v in [0.52..0.98]): Wraparound glowing Art Deco horizontal marquee fascia
 *     ("RADIO CITY MUSIC HALL" in crimson & gold neon on backlit frosted Art Deco glass)
 *   - Bottom-right (u in [0.18..0.99], v in [0.02..0.48]): Secondary glowing Art Deco show-bill marquee return
 */
function makeRadioCityNeonAtlas() {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return makeHeadlessFallbackTex([235, 58, 52, 255]);
  }
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext("2d");

  // Deep Art Deco burgundy-bronze cabinet ground
  ctx.fillStyle = "#1c1317";
  ctx.fillRect(0, 0, 1024, 512);

  // --- REGION B (Left Full-Height Strip: x = 12..168, y = 12..500): Upright Vertical Stacked "RADIO CITY" Blade Sign ---
  {
    const x = 12, y = 12, w = 156, h = 488;
    const bg = ctx.createLinearGradient(x, y, x + w, y);
    bg.addColorStop(0.0, "#420914");
    bg.addColorStop(0.5, "#781022");
    bg.addColorStop(1.0, "#420914");
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);

    // Twin Art Deco vertical glowing gold & ruby-red neon border rails
    ctx.strokeStyle = "#ffd966";
    ctx.lineWidth = 6;
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
    ctx.strokeStyle = "#ff2838";
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 15, y + 15, w - 30, h - 30);

    // Iconic upright vertically-stacked ruby-red & gold neon letters: R A D I O · C I T Y
    const letters = ["R", "A", "D", "I", "O", "★", "C", "I", "T", "Y"];
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const stepY = (h - 46) / letters.length;
    for (let i = 0; i < letters.length; i++) {
      const ly = y + 23 + (i + 0.5) * stepY;
      const isStar = letters[i] === "★";
      ctx.font = isStar ? "900 28px sans-serif" : "900 40px sans-serif";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#ffe07d";
      ctx.strokeText(letters[i], x + w * 0.5, ly);
      ctx.fillStyle = isStar ? "#ffdf76" : "#ff2234";
      ctx.fillText(letters[i], x + w * 0.5, ly);
    }
  }

  // --- REGION A (Top-Right: x = 184..1012, y = 12..242): Wraparound Glowing Art Deco Horizontal Marquee ---
  {
    const x = 184, y = 12, w = 828, h = 230;
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0.0, "#3b1018");
    bg.addColorStop(0.16, "#ffe9b8");
    bg.addColorStop(0.84, "#ffd98c");
    bg.addColorStop(1.0, "#42121a");
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);

    // Art Deco stepped gold & crimson horizontal neon tube bands
    ctx.fillStyle = "#e62432";
    ctx.fillRect(x, y + 6, w, 12);
    ctx.fillRect(x, y + h - 18, w, 12);
    ctx.fillStyle = "#ffdf78";
    ctx.fillRect(x, y + 22, w, 7);
    ctx.fillRect(x, y + h - 29, w, 7);

    // Subtle Art Deco frosted backlit vertical diffuser flutes
    ctx.fillStyle = "rgba(180, 110, 40, 0.10)";
    for (let sx = x + 10; sx < x + w - 10; sx += 16) {
      ctx.fillRect(sx, y + 32, 3, h - 64);
    }

    // Crisp Art Deco neon lettering: "RADIO CITY MUSIC HALL"
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 66px sans-serif";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#ffd65c";
    ctx.strokeText("RADIO CITY MUSIC HALL", x + w * 0.5, y + h * 0.44);
    ctx.fillStyle = "#d91628";
    ctx.fillText("RADIO CITY MUSIC HALL", x + w * 0.5, y + h * 0.44);

    // Warm golden marquee subtitle & bulb row
    ctx.font = "800 28px sans-serif";
    ctx.fillStyle = "#6e1120";
    ctx.fillText("★  SHOWPLACE OF THE NATION  ★", x + w * 0.5, y + h * 0.77);

    // Glowing marquee chase bulbs along top & bottom trim
    ctx.fillStyle = "#fff5cc";
    for (let bx = x + 18; bx < x + w - 12; bx += 26) {
      ctx.beginPath();
      ctx.arc(bx, y + 12, 3.0, 0, Math.PI * 2);
      ctx.arc(bx, y + h - 12, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- REGION C (Bottom-Right: x = 184..1012, y = 264..500): Illuminated Art Deco Side Marquee ---
  {
    const x = 184, y = 264, w = 828, h = 236;
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0.0, "#2f0e15");
    bg.addColorStop(0.18, "#fff0c8");
    bg.addColorStop(0.82, "#ffd984");
    bg.addColorStop(1.0, "#2f0e15");
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = "#df1c2e";
    ctx.fillRect(x, y + 8, w, 12);
    ctx.fillRect(x, y + h - 20, w, 12);
    ctx.fillStyle = "#ffd866";
    ctx.fillRect(x, y + 24, w, 6);
    ctx.fillRect(x, y + h - 30, w, 6);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "900 56px sans-serif";
    ctx.fillStyle = "#b81224";
    ctx.fillText("RADIO CITY", x + w * 0.5, y + h * 0.40);
    ctx.font = "800 32px sans-serif";
    ctx.fillStyle = "#4d0c16";
    ctx.fillText("CHRISTMAS SPECTACULAR • LIVE", x + w * 0.5, y + h * 0.72);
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

/**
 * Maps a BoxGeometry cleanly onto a normalized [u0..u1, v0..v1] sub-rectangle of the Radio City
 * neon atlas on specified faces, with optional 90° rotation for vertical neon blade signs.
 */
function makeMappedSignBoxGeo(w, h, d, u0, v0, u1, v1, faces = [4, 5], rotate90 = false) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute("uv");
  const faceSet = new Set(faces);
  for (let f = 0; f < 6; f++) {
    const base = f * 4;
    if (faceSet.has(f)) {
      if (rotate90) {
        // Maps top-to-bottom along Y onto u0..u1 cleanly!
        uv.setXY(base + 0, u0, v1);
        uv.setXY(base + 1, u0, v0);
        uv.setXY(base + 2, u1, v1);
        uv.setXY(base + 3, u1, v0);
      } else {
        uv.setXY(base + 0, u0, v1);
        uv.setXY(base + 1, u1, v1);
        uv.setXY(base + 2, u0, v0);
        uv.setXY(base + 3, u1, v0);
      }
    } else {
      // Dark bronze/burgundy cabinet bezel edge
      for (let k = 0; k < 4; k++) uv.setXY(base + k, 0.004, 0.996);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Builds all 6 District-8 Midtown East, Madison, 57th St & Radio City 1:1 Landmarks
 * into the shared HeroLandmark context (`ctx` from `src/landmarks/landmarkKit.js`).
 */
export function buildMidtownEastPlaza(ctx) {
  const {
    nightEmissives,
    placeAt,
    sampleLocalGroundY,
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
    addCurvedGlassWall,
    sharedPortalStoneMat,
    sharedWarmLobbyMat,
  } = ctx;

  // =========================================================================
  // 1. 550 MADISON AVENUE / AT&T-SONY BUILDING (197.2m — Philip Johnson, 1984)
  //    Verified BIN: 1035769 | obbW 57.94m x obbD 61.46m | rot -29.24°
  //    East (+X) faces Madison Ave; South (+Z) E 55th St; North (-Z) E 56th St
  //    Draw Calls: 3 DC (roseGranite, mad550Facade, mad550Bronze)
  // =========================================================================
  {
    const g = placeAt(40.761479, -73.973499, -0.51027);
    g.name = "Madison_550_ATT_Sony";
    g.userData = { heroBin: 1035769, heroName: "550 Madison Avenue (AT&T / Sony Building)" };

    const roseGraniteMat = createWeatheredStoneMaterial({
      color: 0xd4a498, // Authentic rose-pink Stony Creek granite
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.66,
      weathering: 0.44,
      blockW: 1.8,
      blockH: 0.82,
      vertexColors: true,
      seed: 81.1,
    });

    const mad550Tex = makeFacadeTexture({
      bg: "#c79488",
      win: "#282e36",
      winDeep: "#141920",
      mullion: "#d5a69a",
      sill: "#deb4a8",
      spandrelTint: "#3a3432",
      cols: 8,
      rows: 14,
      winW: 0.56,
      winH: 0.64,
      verticalRibs: true,
      ribWidth: 0.22,
      glassVariance: 1.05,
      seedOffset: 81,
    });
    const mad550Em = makeFacadeTexture({
      lit: "#ffe2a6",
      cols: 8,
      rows: 14,
      winW: 0.56,
      winH: 0.64,
      isEmissive: true,
      seedOffset: 81,
    });
    const mad550Pbr = makeFacadePbrMap({
      cols: 8,
      rows: 14,
      winW: 0.56,
      winH: 0.64,
      matRough: 0.68,
      matMetal: 0.08,
      winRough: 0.07,
      winMetal: 0.62,
    });

    const mad550FacadeMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: mad550Tex,
      emissive: 0xffe2a4,
      emissiveMap: mad550Em,
      roughnessMap: mad550Pbr,
      metalnessMap: mad550Pbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.48,
      paneW: 2.8,
      paneH: 3.9,
      rollerWave: 0.95,
      iridescence: 0.30,
      metricTile: [22.4, 54.6],
      roofMat: roseGraniteMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 81.2,
    });

    const mad550BronzeMat = createPatinaMetalMaterial({
      color: 0x3b332d,
      roughness: 0.28,
      metalness: 0.82,
      patina: 0.06,
      envMapIntensity: 1.28,
      vertexColors: true,
      seed: 81.3,
    });

    // Footprint safely inside DoITT X:[-26.0..+28.0], Z:[-30.3..+29.9] (clears neighbor 1035776 at X <= -26.3!)
    // Main Madison Ave tower slab occupies East portion X:[-2.2..+27.8] (width 30.0m, depth 58.8m, center X=+12.8, Z=-0.2)
    // Western public garden / atrium annex occupies X:[-25.8..-2.2], Z:[-29.8..+29.4] (height 18.5m)
    const slabCx = 12.8;
    const slabCz = -0.2;
    const slabW = 30.0;
    const slabD = 58.8;
    const eastX = slabCx + slabW * 0.5; // +27.8m (Madison Ave street line)
    const westX = slabCx - slabW * 0.5; // -2.2m

    // Foundation aprons (-2.4m .. +0.05m) flush to +0.44m sidewalk
    addFoundationApron(g, slabW, slabD, slabCx, slabCz);
    addFoundationApron(g, 23.6, 58.6, -14.0, slabCz);

    // --- 1. Western Low-Rise Rose-Granite & Glass Public Garden Annex (0m -> 19.5m) ---
    addBox(g, 23.4, 18.5, 58.2, -0.2, mad550FacadeMat, -14.0, slabCz);
    addParapetRim(g, 23.8, 58.6, 18.3, 1.4, 1.1, roseGraniteMat, -14.0, slabCz, 0xc9968a);
    // Skylit arched glass conservatory spine atop the western public garden annex
    addBox(g, 16.0, 2.6, 46.0, 18.5, mad550BronzeMat, -14.0, slabCz);
    addTintedBox(g, 14.4, 1.8, 44.0, 20.6, sharedWarmLobbyMat, -14.0, slabCz, null, false);

    // --- 2. Monumental 7-Story Madison Avenue Arched Entrance Loggia Base (0m -> 34.5m) ---
    // Recessed rose-granite & glazed base core behind the towering Madison Ave colonnade (X: -2.2 .. +21.6)
    addBox(g, 23.8, 34.5, slabD - 0.6, -0.2, mad550FacadeMat, 9.7, slabCz, 0, true);
    // Corner rose-granite structural piers at West corners of the base core so N/S base walls stay framed
    for (const side of [-1, 1]) {
      addBox(g, 2.8, 34.5, 2.4, -0.2, roseGraniteMat, westX + 1.4, slabCz + side * (slabD * 0.5 - 1.2), 0, true, 0xc9968a);
    }
    // Recessed dark-bronze architectural curtain wall & crisp vertical/horizontal mullions behind the Madison Ave arch!
    addBox(g, 0.85, 31.8, slabD - 6.0, 0.0, mad550BronzeMat, 21.8, slabCz);
    // Mullioned dark-bronze glazed transom grid inside the 7-story central arch bay (y = 7.6 .. 16.8m, zero flat cream sheet!)
    for (const mz of [-5.2, -2.6, 0.0, 2.6, 5.2]) {
      addBox(g, 0.34, 9.4, 0.24, 7.4, mad550BronzeMat, 22.32, slabCz + mz, 0, false, 0x4b4139);
    }
    for (const my of [10.4, 13.4, 16.4]) {
      addBox(g, 0.34, 0.26, 13.6, my, mad550BronzeMat, 22.32, slabCz, 0, false, 0x4b4139);
    }

    // Towering 7-story Madison Avenue monumental rose-granite colonnade (100% flush depth 3.4m at X = eastX - 1.7!)
    // Flanking colonnade piers (y = -0.2 .. 23.8m) supporting continuous flanking entablature (|z| = 9.6 .. 29.4m)
    const flankPierZs = [-28.3, -21.8, -15.2, 15.2, 21.8, 28.3];
    for (const fz of flankPierZs) {
      const pw = Math.abs(fz) > 27.0 ? 2.2 : 2.1;
      addBox(g, 3.4, 24.0, pw, -0.2, roseGraniteMat, eastX - 1.7, slabCz + fz, 0, true, 0xd4a498);
      addBox(g, 3.7, 3.2, pw + 0.42, -0.2, roseGraniteMat, eastX - 1.7, slabCz + fz, 0, true, 0xb8867a);
    }
    // Monumental inner arch jamb piers (|z| = 7.2 .. 9.6m, centered at ±8.4, pw = 2.4m, height = 21.4m -> seamlessly meets arch springing!)
    for (const side of [-1, 1]) {
      addBox(g, 3.4, 21.4, 2.4, -0.2, roseGraniteMat, eastX - 1.7, slabCz + side * 8.4, 0, true, 0xd4a498);
      addBox(g, 3.7, 3.2, 2.82, -0.2, roseGraniteMat, eastX - 1.7, slabCz + side * 8.4, 0, true, 0xb8867a);
      // Flanking colonnade entablature (|z| = 9.6 .. 29.4m, exact same 3.4m depth, zero overhang past inner pier!)
      addBox(g, 3.4, 10.9, 19.8, 23.6, roseGraniteMat, eastX - 1.7, slabCz + side * 19.5, 0, true, 0xd4a498);
    }

    // ICONIC 7-STORY MONUMENTAL SEMICIRCULAR ARCH SPANDREL WALL (single unified seamless extrusion -> 0 horns, 0 seams!)
    // Spans Z in [-9.6 .. +9.6], Y in [21.2 .. 34.5m], with semicircular arch opening R = 7.2m cleanly punched out!
    {
      const archR = 7.2;
      const spandrelHalfW = 9.6;
      const spandrelH = 13.3; // 21.2 + 13.3 = 34.5m exact!
      const spShape = new THREE.Shape();
      spShape.moveTo(-spandrelHalfW, 0);
      spShape.lineTo(-archR, 0);
      const segs = 28;
      for (let i = 1; i <= segs; i++) {
        const a = Math.PI - (i / segs) * Math.PI; // PI -> 0 over top semicircular arch
        spShape.lineTo(Math.cos(a) * archR, Math.sin(a) * archR);
      }
      spShape.lineTo(spandrelHalfW, 0);
      spShape.lineTo(spandrelHalfW, spandrelH);
      spShape.lineTo(-spandrelHalfW, spandrelH);
      spShape.closePath();
      const spGeo = new THREE.ExtrudeGeometry(spShape, { depth: 3.4, bevelEnabled: false });
      spGeo.translate(0, 0, -1.7);
      spGeo.rotateY(Math.PI * 0.5);
      const spMesh = new THREE.Mesh(spGeo, roseGraniteMat);
      spMesh.position.set(eastX - 1.7, 21.2, slabCz);
      spMesh.castShadow = true;
      spMesh.userData.tintColor = 0xd4a498;
      g.add(spMesh);

      // Subtle molded stone archivolt molding ring flush on East Madison Ave arch face
      const archTrim = new THREE.Mesh(makeSemicircularArchGeo(archR + 0.55, archR, 0.36), roseGraniteMat);
      archTrim.rotation.y = Math.PI * 0.5;
      archTrim.position.set(eastX + 0.02, 21.2, slabCz);
      archTrim.userData.tintColor = 0xe0b5aa;
      g.add(archTrim);
    }

    // Iconic circular glazed rose-oculus medallion recessed high inside the 7-story Madison Ave arch!
    const archOculusRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.38, 10, 24), mad550BronzeMat);
    archOculusRing.rotation.y = Math.PI * 0.5;
    archOculusRing.position.set(22.4, 21.2, slabCz);
    g.add(archOculusRing);
    const archOculusGlow = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 0.26, 20), sharedWarmLobbyMat);
    archOculusGlow.rotation.z = Math.PI * 0.5;
    archOculusGlow.position.set(22.25, 21.2, slabCz);
    archOculusGlow.castShadow = false;
    g.add(archOculusGlow);
    // Radiating bronze spokes inside the monumental arch oculus
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI;
      const dy = Math.sin(a) * 3.95;
      const dz = Math.cos(a) * 3.95;
      addRibStrut(g, [22.42, 21.2 - dy, slabCz - dz], [22.42, 21.2 + dy, slabCz + dz], 0.16, 0.16, mad550BronzeMat, false);
    }

    // Grand Revolving-Door Lobby Portal recessed inside the monumental Madison Ave arch (+X)
    addGrandRevolvingPortal(g, 22.0, slabCz, Math.PI * 0.5, 11.4, 7.6, {
      frameMat: mad550BronzeMat,
      surroundMat: roseGraniteMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.2,
      canopyY: 4.1,
    });
    // Secondary E 55th St (+Z) & E 56th St (-Z) rose-granite side portals
    addGrandRevolvingPortal(g, slabCx, slabCz + slabD * 0.5, 0, 9.2, 6.4, {
      frameMat: mad550BronzeMat,
      surroundMat: roseGraniteMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.2,
      canopyY: 3.7,
    });

    // Bold 7th-floor molded rose-granite cornice belt separating the base loggia from the main shaft
    addBox(g, slabW + 1.2, 2.2, slabD + 1.2, 33.6, roseGraniteMat, slabCx, slabCz, 0, true, 0xddb0a4);

    // --- 3. Main Rose-Pink Granite & Recessed Bronze-Glazed Shaft (35.5m -> 166.0m) ---
    addBox(g, slabW - 0.6, 130.5, slabD - 0.6, 35.5, mad550FacadeMat, slabCx, slabCz);

    // Sculpted 3D projecting vertical rose-granite piers marching cleanly up East & West faces!
    const shaftPierZs = [-22.2, -15.6, -9.0, -2.4, 4.2, 10.8, 17.4, 24.0];
    for (const pz of shaftPierZs) {
      addBox(g, slabW + 0.5, 130.8, 1.25, 35.5, roseGraniteMat, slabCx, slabCz + pz, 0, true, 0xd4a498);
    }
    // Separate East & West corner piers (leaves North 56th St & South 55th St glazed windows cleanly exposed!)
    for (const sz of [-28.5, 28.5]) {
      for (const sx of [eastX - 1.0, westX + 1.0]) {
        addBox(g, 2.4, 130.8, 2.2, 35.5, roseGraniteMat, sx, slabCz + sz, 0, true, 0xd4a498);
      }
    }
    // Sculpted vertical piers on North (56th St) & South (55th St) glazed flanks
    for (const px of [-8.2, 0.0, 8.2]) {
      addBox(g, 1.35, 130.8, slabD + 0.5, 35.5, roseGraniteMat, slabCx + px, slabCz, 0, true, 0xd4a498);
    }
    // Horizontal classical granite spandrel belt courses at 1/3, 2/3, and main crown cornice (164.5m)
    addBox(g, slabW + 0.8, 1.5, slabD + 0.8, 82.0, roseGraniteMat, slabCx, slabCz, 0, true, 0xd9aca0);
    addBox(g, slabW + 0.8, 1.5, slabD + 0.8, 128.0, roseGraniteMat, slabCx, slabCz, 0, true, 0xd9aca0);
    addBox(g, slabW + 1.8, 3.2, slabD + 1.8, 163.2, roseGraniteMat, slabCx, slabCz, 0, true, 0xe0b5aa);

    // --- 4. ICONIC "CHIPPENDALE" BROKEN-PEDIMENT CROWN WITH GIANT CIRCULAR OCULUS CUTOUT (166.0m -> 197.2m!) ---
    const crownBaseY = 166.0;
    const pedH = 30.35; // Pediment + projecting raking cornice molding reaches EXACT 197.2m!
    const halfD = slabD * 0.5; // 29.4m
    const ocR = 6.8; // Giant unmistakable 13.6m-wide circular sky oculus cutout!

    // Recessed dark-bronze mechanical attic strictly inside the sloping Chippendale roof envelope
    // (zSpan = 22.0m -> |z| <= 11.0m where roof underside is ~189.5m; attic top 179.5m clears by 10m!)
    addBox(g, slabW - 6.8, 13.5, 22.0, crownBaseY, mad550BronzeMat, slabCx, slabCz);
    // Warm architectural uplight band tucked strictly inside the circular oculus trough floor (y = 179.6..181.0m < 189.5m!)
    addTintedBox(g, slabW - 7.0, 1.4, ocR * 1.45, crownBaseY + 13.6, sharedWarmLobbyMat, slabCx, slabCz, null, false);

    // Build exact Chippendale broken-pediment profile in Z-Y plane (extruded along X!)
    function makeChippendaleGeo(extrudeDepth, inset = 0) {
      const hd = halfD - inset;
      const r = ocR + inset * 0.4;
      const topH = pedH - inset * 0.5;
      const s = new THREE.Shape();
      s.moveTo(-hd, 0);
      s.lineTo(-hd, 4.4);
      s.lineTo(-r, topH);
      // Concave semicircular U-cutout dipping cleanly DOWNWARD from (-r, topH) to (+r, topH)
      const segs = 20;
      for (let i = 1; i <= segs; i++) {
        const a = Math.PI + (i / segs) * Math.PI;
        s.lineTo(Math.cos(a) * r, topH + Math.sin(a) * r);
      }
      s.lineTo(hd, 4.4);
      s.lineTo(hd, 0);
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: extrudeDepth, bevelEnabled: false });
      geo.translate(0, 0, -extrudeDepth * 0.5);
      geo.rotateY(Math.PI * 0.5); // Shape X -> local -Z (symmetric), extrude Z -> local +X
      return geo;
    }

    // East (Madison Ave) & West Chippendale broken-pediment granite facade gables
    const gableGeo = makeChippendaleGeo(3.4, 0);
    for (const gx of [eastX - 1.7, westX + 1.7]) {
      const m = new THREE.Mesh(gableGeo, roseGraniteMat);
      m.position.set(gx, crownBaseY, slabCz);
      m.castShadow = true;
      g.add(m);
    }

    // Sloping granite flank roofs connecting East & West gables on North (-Z) and South (+Z) slopes,
    // leaving the giant central circular oculus cutout 100% OPEN TO THE SKY!
    const slopeLen = Math.hypot(halfD - ocR, pedH - 4.4);
    const slopeAng = Math.atan2(pedH - 4.4, halfD - ocR);
    for (const side of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(slabW - 0.6, 2.2, slopeLen + 1.2), roseGraniteMat);
      roof.position.set(
        slabCx,
        crownBaseY + 4.4 + (pedH - 4.4) * 0.5 - 0.85,
        slabCz + side * ((halfD + ocR) * 0.5)
      );
      roof.rotation.x = side * slopeAng;
      roof.castShadow = true;
      g.add(roof);

      // Proud projecting raking classical stone cornice beams along East & West pediment slopes
      for (const gx of [eastX + 0.35, westX - 0.35]) {
        addRibStrut(
          g,
          [gx, crownBaseY + 4.5, slabCz + side * (halfD + 0.5)],
          [gx, crownBaseY + pedH + 0.35, slabCz + side * (ocR - 0.1)],
          1.1,
          1.55,
          roseGraniteMat,
          true,
          0xe2bab0
        );
      }
    }
    // Lower side cheeks below sloping roof ends
    for (const side of [-1, 1]) {
      addBox(g, slabW, 4.8, 2.8, crownBaseY, roseGraniteMat, slabCx, slabCz + side * (halfD - 1.4), 0, true, 0xd4a498);
    }
    // Circular oculus rim molding highlighting the iconic sky cutout on East & West peaks
    for (const gx of [eastX + 0.2, westX - 0.2]) {
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(ocR + 0.35, 0.52, 8, 20, Math.PI),
        roseGraniteMat
      );
      rim.rotation.y = Math.PI * 0.5;
      rim.rotation.z = Math.PI; // Bottom half-ring hugging the U-cutout!
      rim.position.set(gx, crownBaseY + pedH, slabCz);
      rim.userData.tintColor = 0xe2bab0;
      g.add(rim);
    }
  }

  // =========================================================================
  // 2. LIPSTICK BUILDING (885 Third Ave, 138.1m) + EAST ANNEX (37.9m)
  //    Verified BINs: 1038549 (Tower) + 1085111 (East Annex) | rot -28.9°
  //    West (-X) faces Third Ave; South (+Z) E 53rd St; North (-Z) E 54th St
  //    Draw Calls: 3 DC (lipGranite, lipCurtain, lipSteel)
  // =========================================================================
  {
    const g = placeAt(40.757898, -73.968844, -0.5044);
    g.name = "Lipstick_Building_885_Third";
    g.userData = {
      heroBin: 1038549,
      extraBins: [1085111],
      heroName: "Lipstick Building (885 Third Avenue)",
    };

    const lipGraniteMat = createWeatheredStoneMaterial({
      color: 0xb6554e, // Polished Imperial reddish-pink granite
      roughness: 0.42,
      metalness: 0.10,
      envMapIntensity: 0.92,
      weathering: 0.32,
      blockW: 1.5,
      blockH: 0.65,
      vertexColors: true,
      seed: 82.1,
    });

    const lipTex = makeFacadeTexture({
      bg: "#b8564e",
      win: "#263442",
      winDeep: "#141d26",
      mullion: "#d8e0e8",
      sill: "#dce4ec",
      spandrelTint: "#a94740",
      cols: 12,
      rows: 16,
      winH: 0.52,
      horizontalRibbon: true,
      horizontalBands: true,
      glassVariance: 1.0,
      seedOffset: 82,
    });
    const lipEm = makeFacadeTexture({
      lit: "#ffe5b0",
      cols: 12,
      rows: 16,
      winH: 0.52,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 82,
    });
    const lipPbr = makeFacadePbrMap({
      cols: 12,
      rows: 16,
      winH: 0.52,
      horizontalRibbon: true,
      matRough: 0.36,
      matMetal: 0.16,
      winRough: 0.06,
      winMetal: 0.68,
    });

    const lipCurtainMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: lipTex,
      emissive: 0xffe4aa,
      emissiveMap: lipEm,
      roughnessMap: lipPbr,
      metalnessMap: lipPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.65,
      paneW: 2.2,
      paneH: 3.7,
      rollerWave: 1.05,
      iridescence: 0.38,
      metricTile: [26.4, 59.2],
      roofMat: lipGraniteMat,
      nightEmissives,
      baseIntensity: 1.12,
      seed: 82.2,
    });

    const lipSteelMat = createPatinaMetalMaterial({
      color: 0xe2eaf2, // Gleaming silver stainless-steel trim rings & penthouse louvers
      roughness: 0.20,
      metalness: 0.86,
      patina: 0.0,
      envMapIntensity: 1.48,
      vertexColors: true,
      seed: 82.3,
    });

    // Elliptical foundation apron strictly inside DoITT rX=14.9m, rZ=28.8m
    addFoundationCylApron(g, 14.8, 28.6, 36, 0, 0);

    // --- 1. Iconic Third Avenue Red-Granite Columned Ground Colonnade (0m -> 12.2m) ---
    // Recessed elliptical glass & dark-steel ground lobby core
    addCurvedGlassWall(g, {
      yBot: -0.2,
      yTop: 12.2,
      heightSegs: 2,
      radialSegs: 36,
      rX: 11.4,
      rZ: 24.4,
      mat: lipCurtainMat,
      capTop: false,
    });
    // 18 monumental cylindrical polished Imperial-red granite colonnade columns ringing the ellipse!
    const colCount = 18;
    for (let i = 0; i < colCount; i++) {
      const a = (i / colCount) * Math.PI * 2;
      const cx = Math.cos(a) * 13.75;
      const cz = -Math.sin(a) * 27.35;
      addCyl(g, 0.92, 0.98, 12.4, 14, -0.2, lipGraniteMat, cx, cz, true, 0xb8554d);
      // Brushed stainless-steel column base & capital collars
      addCyl(g, 1.04, 1.04, 0.45, 14, 0.0, lipSteelMat, cx, cz, false);
      addCyl(g, 1.06, 1.06, 0.42, 14, 11.75, lipSteelMat, cx, cz, false);
    }
    // Ground colonnade soffit slab & Third Ave (-X) grand revolving-door lobby entrance!
    addCurvedGlassWall(g, {
      yBot: 11.6,
      yTop: 13.2,
      heightSegs: 1,
      radialSegs: 40,
      rX: 14.95,
      rZ: 28.8,
      mat: lipGraniteMat,
      capTop: true,
      capMat: lipGraniteMat,
    });
    addGrandRevolvingPortal(g, -11.3, 0, -Math.PI * 0.5, 10.6, 7.2, {
      frameMat: lipSteelMat,
      surroundMat: lipGraniteMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.3,
      canopyY: 3.9,
    });

    // --- 2. Three Telescoping "Lipstick Tube" Elliptical Tiers (13.0m -> 130.5m) ---
    // Slight eccentric +X shift (matching real-world 885 Third Ave where steps pull back dramatically from Third Ave!)
    const tiers = [
      { yBot: 13.0, yTop: 64.0, rX: 14.8, rZ: 28.6, cx: 0.0 },
      { yBot: 64.0, yTop: 102.0, rX: 12.2, rZ: 23.6, cx: 1.7 },
      { yBot: 102.0, yTop: 130.5, rX: 9.5, rZ: 18.6, cx: 3.4 },
    ];

    for (const tier of tiers) {
      // Main elliptical banded red-granite & recessed dark ribbon glass shaft
      addCurvedGlassWall(g, {
        yBot: tier.yBot,
        yTop: tier.yTop,
        heightSegs: 4,
        radialSegs: 44,
        cx: tier.cx,
        cz: 0,
        rX: tier.rX,
        rZ: tier.rZ,
        mat: lipCurtainMat,
        capTop: true,
        capMat: lipGraniteMat,
      });

      // Signature proud polished red-granite cornice & gleaming brushed-steel collar rings at top & mid-bands!
      const bandYs = [tier.yBot + 0.2, (tier.yBot + tier.yTop) * 0.5, tier.yTop - 1.35];
      for (const by of bandYs) {
        addCurvedGlassWall(g, {
          yBot: by,
          yTop: by + 1.35,
          heightSegs: 1,
          radialSegs: 40,
          cx: tier.cx,
          cz: 0,
          rX: tier.rX + 0.26,
          rZ: tier.rZ + 0.26,
          mat: lipGraniteMat,
          capTop: by > tier.yTop - 2.0,
          capMat: lipGraniteMat,
        });
        // Razor-crisp silver stainless-steel accent trim band hugging the granite band
        addCurvedGlassWall(g, {
          yBot: by + 1.32,
          yTop: by + 1.64,
          heightSegs: 1,
          radialSegs: 40,
          cx: tier.cx,
          cz: 0,
          rX: tier.rX + 0.34,
          rZ: tier.rZ + 0.34,
          mat: lipSteelMat,
          capTop: false,
        });
      }
    }

    // --- 3. Crowning Silver Stainless-Steel Mechanical Penthouse Tube (130.5m -> 138.1m!) ---
    addCurvedGlassWall(g, {
      yBot: 130.5,
      yTop: 137.4,
      heightSegs: 2,
      radialSegs: 36,
      cx: 3.4,
      cz: 0,
      rX: 7.4,
      rZ: 14.5,
      mat: lipSteelMat,
      capTop: true,
      capMat: lipSteelMat,
      tintColor: 0xccd6e0,
    });
    // Gleaming brushed-steel crown coping rim at exact 138.1m
    addCurvedGlassWall(g, {
      yBot: 137.3,
      yTop: 138.1,
      heightSegs: 1,
      radialSegs: 36,
      cx: 3.4,
      cz: 0,
      rX: 7.75,
      rZ: 14.9,
      mat: lipSteelMat,
      capTop: true,
      capMat: lipSteelMat,
    });

    // --- 4. Verified 885 Third Avenue East Annex (BIN 1085111, 37.9m) ---
    // Exact DoITT parcel spans Tower local X:[+13.5..+33.3], Z:[-28.8..+0.9] (clears neighbors 1038567 & 1038550!)
    const annexCx = 23.4;
    const annexCz = -13.95;
    const annexW = 19.6;
    const annexD = 29.4;
    const annexGroundDelta = sampleLocalGroundY(
      { x: g.position.x, z: g.position.z },
      g.position.y,
      -0.5044,
      annexCx,
      annexCz,
      true
    );
    const annexY0 = Math.min(0, annexGroundDelta);
    addFoundationApron(g, annexW, annexD, annexCx, annexCz, annexY0 - 2.4, annexY0 + 0.05);
    addBox(g, annexW, 36.6 - annexY0, annexD, annexY0, lipCurtainMat, annexCx, annexCz);
    addParapetRim(g, annexW + 0.4, annexD + 0.4, 36.5, 1.4, 0.9, lipGraniteMat, annexCx, annexCz, 0xb8554d);
    // Matching horizontal silver-steel belt stripes on the East Annex
    for (const ay of [12.0, 24.5, 36.2]) {
      addBox(g, annexW + 0.5, 0.45, annexD + 0.5, ay, lipSteelMat, annexCx, annexCz, 0, false);
    }
  }

  // =========================================================================
  // 3. GENERAL ELECTRIC BUILDING (570 Lexington Ave, 195.1m — Cross & Cross, 1931)
  //    Verified BIN: 1036459 | obbW 53.56m x obbD 33.91m | rot -29.17°
  //    East (+X) faces Lexington Ave; North (-Z) faces E 51st St; West (-X) abuts St. Bart's
  //    Draw Calls: 4 DC (geBrick, geFacade, geBronze, geCrownAmber)
  // =========================================================================
  {
    const g = placeAt(40.757092, -73.972451, -0.509112);
    g.name = "GE_Building_570_Lexington";
    g.userData = { heroBin: 1036459, heroName: "General Electric Building (570 Lexington Ave)" };

    // Bright rose-buff base allows vertex-color tinting between salmon-rose brick & lighter carved terracotta!
    const geBrickMat = createWeatheredStoneMaterial({
      color: 0xe6b59f,
      roughness: 0.80,
      metalness: 0.04,
      envMapIntensity: 0.58,
      weathering: 0.62,
      blockW: 0.65,
      blockH: 0.28,
      vertexColors: true,
      seed: 83.1,
    });
    const SALMON_BRICK = 0xc97b63;
    const TERRA_TRIM = 0xe4b29c;

    const geTex = makeFacadeTexture({
      bg: "#c97b63",
      win: "#283544",
      winDeep: "#151d28",
      mullion: "#dda891",
      sill: "#e8bca6",
      cols: 8,
      rows: 16,
      winW: 0.48,
      winH: 0.62,
      verticalRibs: true,
      ribWidth: 0.20,
      terracottaFins: { color: "#dca48c", finWidth: 0.13, shadowAlpha: 0.34 },
      seedOffset: 83,
    });
    const geEm = makeFacadeTexture({
      lit: "#ffdf9c",
      cols: 8,
      rows: 16,
      winW: 0.48,
      winH: 0.62,
      isEmissive: true,
      seedOffset: 83,
    });
    const gePbr = makeFacadePbrMap({
      cols: 8,
      rows: 16,
      winW: 0.48,
      winH: 0.62,
      matRough: 0.82,
      matMetal: 0.04,
      winRough: 0.09,
      winMetal: 0.56,
      terracottaFins: { finWidth: 0.13 },
    });

    const geFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: geTex,
      emissive: 0xffdc96,
      emissiveMap: geEm,
      roughnessMap: gePbr,
      metalnessMap: gePbr,
      roughness: 1.0,
      metalness: 1.0,
      weathering: 0.56,
      metricTile: [18.4, 48.0],
      roofMat: geBrickMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 83.2,
    });

    const geBronzeMat = createPatinaMetalMaterial({
      color: 0xd9a85c, // Gilded Art Deco bronze (tints smoothly to dark bronze too)
      roughness: 0.26,
      metalness: 0.82,
      patina: 0.08,
      envMapIntensity: 1.36,
      vertexColors: true,
      seed: 83.3,
    });

    // Warm golden-amber glowing inner Gothic-Art-Deco filigree lantern crown!
    const geCrownAmberMat = createImperfectGlassMaterial({
      color: 0xffd796,
      emissive: 0xffb340,
      roughness: 0.16,
      metalness: 0.32,
      envMapIntensity: 1.35,
      paneW: 1.8,
      paneH: 3.2,
      rollerWave: 0.65,
      iridescence: 0.20,
      nightEmissives,
      dayBase: 0.22,
      baseIntensity: 2.35,
      seed: 83.4,
    });

    // Exact DoITT footprint polygon (with iconic rounded Lexington & 51st St NE corner! Clears St. Bart's & south neighbor!)
    const geBasePts = [
      [-26.9, 14.5],
      [-4.2, 14.5],
      [-4.2, 17.1],
      [26.0, 17.1],
      [26.0, -12.4],
      [25.2, -14.5],
      [23.6, -15.8],
      [21.6, -16.3],
      [-26.9, -16.3],
    ];
    addFoundationShapeApron(g, geBasePts, 0.20, 0, 0);

    // --- 1. Salmon-Rose Brick & Terracotta Podium Base (0m -> 38.0m) ---
    addPolyExtrude(g, geBasePts, -0.2, 38.2, geFacadeMat, true);
    // Carved terracotta podium cornice parapet & rounded NE corner Art Deco finial pilaster
    addBox(g, 53.1, 1.8, 30.8, 37.2, geBrickMat, -0.45, -0.9, 0, true, TERRA_TRIM);
    addBox(g, 30.4, 1.8, 3.0, 37.2, geBrickMat, 10.9, 15.8, 0, true, TERRA_TRIM);
    // Iconic Art Deco Lexington Ave (+X) & E 51st St (-Z) gilded-bronze & terracotta lobby entrances!
    addGrandRevolvingPortal(g, 26.0, 1.5, Math.PI * 0.5, 10.4, 8.6, {
      frameMat: geBronzeMat,
      frameTint: 0x5c4732,
      surroundMat: geBrickMat,
      surroundTint: TERRA_TRIM,
      accentMat: geBronzeMat,
      accentTint: 0xd9a85c,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.6,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(g, 4.5, -16.3, Math.PI, 8.2, 7.0, {
      frameMat: geBronzeMat,
      frameTint: 0x5c4732,
      surroundMat: geBrickMat,
      surroundTint: TERRA_TRIM,
      accentMat: geBronzeMat,
      accentTint: 0xd9a85c,
      style: "deco",
      revolvingCount: 1,
      canopyDepth: 2.2,
      canopyY: 3.8,
    });

    // --- 2. Stepped Art Deco Mid-Setback Shoulders (38.0m -> 68.0m) ---
    const towerCx = 4.2;
    const towerCz = -0.8;
    addPolyExtrude(g, makeChamferRectPts(38.0, 27.6, 3.5, towerCx, towerCz), 38.0, 18.0, geFacadeMat, true);
    addParapetRim(g, 38.4, 28.0, 55.6, 1.8, 1.1, geBrickMat, towerCx, towerCz, TERRA_TRIM);
    addPolyExtrude(g, makeChamferRectPts(29.0, 24.8, 4.6, towerCx, towerCz), 56.0, 14.0, geFacadeMat, true);

    // --- 3. Iconic Octagonal Stepped Salmon-Rose Tower Shaft (70.0m -> 158.0m) ---
    const octTiers = [
      { yBot: 70.0, h: 52.0, r: 12.6 },  // 70 -> 122m
      { yBot: 122.0, h: 22.0, r: 10.6 }, // 122 -> 144m
      { yBot: 144.0, h: 14.0, r: 8.8 },  // 144 -> 158m
    ];
    for (const ot of octTiers) {
      addPolyExtrude(g, makeOctagonPts(ot.r, Math.PI / 8, 1.04, 0.96, towerCx, towerCz), ot.yBot, ot.h, geFacadeMat, true);
      // 8 projecting vertical Gothic-Art-Deco corner buttress ribs & corner finial pinnacles!
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
        const rx = towerCx + Math.cos(a) * ot.r * 1.04;
        const rz = towerCz - Math.sin(a) * ot.r * 0.96;
        addBox(g, 1.15, ot.h + 2.4, 1.15, ot.yBot, geBrickMat, rx, rz, a, true, TERRA_TRIM);
        // Sculpted terracotta Gothic pinnacle needle atop each setback corner
        addCyl(g, 0.14, 0.56, 4.4, 6, ot.yBot + ot.h + 2.2, geBrickMat, rx, rz, true, TERRA_TRIM);
      }
      // Subtle setback crown terracotta belt
      addPolyExtrude(g, makeOctagonPts(ot.r + 0.45, Math.PI / 8, 1.04, 0.96, towerCx, towerCz), ot.yBot + ot.h - 1.4, 1.6, geBrickMat, true, TERRA_TRIM);
    }

    // --- 4. ORNATE OPEN-TRACERY "LIGHTNING-BOLT" GOTHIC-ART-DECO CROWN (158.0m -> 195.1m!) ---
    // Warm golden-amber glowing octagonal inner lantern core
    addCyl(g, 4.4, 6.2, 22.5, 8, 158.0, geCrownAmberMat, towerCx, towerCz, false);
    addCyl(g, 1.8, 4.4, 9.5, 8, 180.5, geCrownAmberMat, towerCx, towerCz, false);

    // 8 towering open-tracery Gothic-Art-Deco terracotta buttress fins, pointed arches & lightning-bolt filigree!
    const crownR = 8.4;
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
      const aNext = Math.PI / 8 + ((i + 1) / 8) * Math.PI * 2;
      const aMid = (a + aNext) * 0.5;

      // Corner vertical filigree buttress pier rising from 158m -> 185.5m
      const bx = towerCx + Math.cos(a) * crownR;
      const bz = towerCz - Math.sin(a) * crownR;
      addBox(g, 1.05, 25.5, 1.65, 158.0, geBrickMat, bx, bz, a, true, TERRA_TRIM);
      // Soaring corner Gothic pinnacle & gilded lightning finial spike
      addCyl(g, 0.12, 0.58, 7.2, 6, 183.5, geBrickMat, bx, bz, true, TERRA_TRIM);
      addCyl(g, 0.06, 0.18, 2.4, 6, 190.5, geBronzeMat, bx, bz, false, 0xe8bd66);

      // Pointed open-tracery Gothic arch framing each of the 8 illuminated amber bays!
      const faceDist = crownR * Math.cos(Math.PI / 8);
      const fx = towerCx + Math.cos(aMid) * faceDist;
      const fz = towerCz - Math.sin(aMid) * faceDist;
      const gothicArch = new THREE.Mesh(makePointedArchGeo(2.55, 8.8, 0.72, 1.1), geBrickMat);
      gothicArch.position.set(fx, 166.0, fz);
      gothicArch.rotation.y = aMid - Math.PI * 0.5;
      gothicArch.userData.tintColor = TERRA_TRIM;
      gothicArch.castShadow = true;
      g.add(gothicArch);

      // Iconic zig-zag Art Deco "radio-wave / lightning-bolt" crown filigree ribs converging to the 195.1m peak!
      const pBase = [bx, 181.5, bz];
      const pZig1 = [towerCx + Math.cos(a) * 5.6, 185.2, towerCz - Math.sin(a) * 5.6];
      const pZig2 = [towerCx + Math.cos(a + 0.14) * 3.8, 188.4, towerCz - Math.sin(a + 0.14) * 3.8];
      const pApex = [towerCx, 193.6, towerCz];
      addRibStrut(g, pBase, pZig1, 0.44, 0.44, geBrickMat, true, TERRA_TRIM);
      addRibStrut(g, pZig1, pZig2, 0.36, 0.36, geBronzeMat, true, 0xe8bd66);
      addRibStrut(g, pZig2, pApex, 0.28, 0.28, geBrickMat, true, TERRA_TRIM);

      // Cross-tracery Gothic lancet mullions across the open amber lantern bays
      addRibStrut(
        g,
        [fx, 158.5, fz],
        [towerCx + Math.cos(aMid) * (faceDist * 0.78), 180.5, towerCz - Math.sin(aMid) * (faceDist * 0.78)],
        0.32,
        0.48,
        geBrickMat,
        false,
        SALMON_BRICK
      );
    }

    // Crown finial lantern & golden Art Deco starburst tip reaching EXACT 195.1m!
    addCyl(g, 0.12, 0.95, 5.2, 8, 189.9, geBronzeMat, towerCx, towerCz, true, 0xf0c76e);
  }

  // =========================================================================
  // 4A. GENERAL MOTORS BUILDING (767 Fifth Ave, 214.9m — Edward Durell Stone, 1968)
  //     Verified BIN: 1036082 | obbW 100.08m x obbD 60.84m | rot -29.03°
  //     West (-X) faces Fifth Ave Apple Plaza; East (+X) Madison Ave;
  //     South (+Z) E 58th St; North (-Z) E 59th St
  //     Draw Calls: 3 DC (gmMarble, gmGlass, gmBronze)
  // =========================================================================
  {
    const g = placeAt(40.763548, -73.972269, -0.506615);
    g.name = "General_Motors_Building";
    g.userData = { heroBin: 1036082, heroName: "General Motors Building (767 Fifth Ave)" };

    const gmMarbleMat = createWeatheredStoneMaterial({
      color: 0xf4f1ea, // Crisp white Georgia marble
      roughness: 0.68,
      metalness: 0.04,
      envMapIntensity: 0.68,
      weathering: 0.34,
      blockW: 1.85,
      blockH: 0.90,
      vertexColors: true,
      seed: 84.1,
    });

    const gmTex = makeFacadeTexture({
      bg: "#ede9e0",
      win: "#293542",
      winDeep: "#141b24",
      mullion: "#3a322b",
      sill: "#f4f0e8",
      spandrelTint: "#2d2824",
      cols: 10,
      rows: 18,
      winW: 0.72,
      winH: 0.68,
      verticalRibs: true,
      ribWidth: 0.18,
      glassVariance: 1.1,
      seedOffset: 84,
    });
    const gmEm = makeFacadeTexture({
      lit: "#ffe8b4",
      cols: 10,
      rows: 18,
      winW: 0.72,
      winH: 0.68,
      isEmissive: true,
      seedOffset: 84,
    });
    const gmPbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.72,
      winH: 0.68,
      matRough: 0.66,
      matMetal: 0.08,
      winRough: 0.06,
      winMetal: 0.66,
    });

    const gmGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: gmTex,
      emissive: 0xffe6b0,
      emissiveMap: gmEm,
      roughnessMap: gmPbr,
      metalnessMap: gmPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.66,
      paneW: 2.3,
      paneH: 3.8,
      rollerWave: 1.08,
      iridescence: 0.38,
      metricTile: [23.0, 68.4],
      roofMat: gmMarbleMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 84.2,
    });

    const gmBronzeMat = createPatinaMetalMaterial({
      color: 0x3b332b, // Rich dark anodized architectural bronze bay frames
      roughness: 0.25,
      metalness: 0.84,
      patina: 0.05,
      envMapIntensity: 1.32,
      vertexColors: true,
      seed: 84.3,
    });

    // Exact DoITT footprint:
    //   Main sheer white-marble tower: X in [-44.3 .. +48.0] (92.3m E-W, center X=+1.85), Z in [-30.2 .. +30.1] (60.3m N-S, center Z=-0.05)
    //   Projecting West Fifth Ave lobby wing: X in [-51.6 .. -44.3], Z in [-14.7 .. +14.8]
    const mainCx = 1.85;
    const mainCz = -0.05;
    const mainW = 91.6;
    const mainD = 59.6;

    // Foundation aprons (-2.4m .. +0.05m)
    addFoundationApron(g, mainW + 0.6, mainD + 0.6, mainCx, mainCz);
    addFoundationApron(g, 7.6, 29.6, -47.9, 0.05);

    // --- 1. Recessed Double-Height Dark-Bronze Retail Arcade Base (0m -> 11.8m) ---
    addBox(g, mainW - 3.6, 12.0, mainD - 3.6, -0.2, gmBronzeMat, mainCx, mainCz);
    // Projecting West Fifth Ave retail/lobby pavilion facing directly onto the Apple Fifth Ave Plaza!
    addBox(g, 7.6, 10.6, 29.4, -0.2, gmGlassMat, -47.7, 0.05);
    addParapetRim(g, 8.0, 29.8, 10.2, 1.2, 0.9, gmMarbleMat, -47.7, 0.05);
    // Crisp white marble colonnade piers around the projecting Fifth Ave pavilion
    for (const pz of [-14.2, -7.2, 0.0, 7.2, 14.2]) {
      addBox(g, 1.35, 11.4, 1.25, -0.2, gmMarbleMat, -51.2, pz);
    }

    // --- 2. Sheer 50-Story White Georgia Marble & Dark-Bronze Bay-Window Slab (11.6m -> 206.5m) ---
    addBox(g, mainW - 1.6, 195.2, mainD - 1.6, 11.5, gmGlassMat, mainCx, mainCz);

    // ICONIC PROJECTING TRIANGULAR / PRISMATIC WHITE GEORGIA MARBLE VERTICAL PIERS
    // rising sheer from the sidewalk (y = 0) all the way to the 214.9m crown roofline!
    // Rotated 45° square prisms form authentic crisp projecting triangular marble vertical blades!
    const xPiers = 15; // Along 59th St (-Z) & 58th St (+Z) long facades
    for (let i = 0; i <= xPiers; i++) {
      const px = mainCx - mainW * 0.5 + 1.0 + (i / xPiers) * (mainW - 2.0);
      const isCorner = i === 0 || i === xPiers;
      const pw = isCorner ? 2.4 : 1.55;
      for (const side of [-1, 1]) {
        const pz = mainCz + side * (mainD * 0.5 - 0.55);
        addBox(g, pw, 215.0, pw, -0.2, gmMarbleMat, px, pz, Math.PI * 0.25, true);
      }
      // Subtle projecting dark-bronze V-bay window spine halfway between every pair of marble piers!
      if (i < xPiers) {
        const bx = px + (mainW - 2.0) / (xPiers * 2);
        for (const side of [-1, 1]) {
          addBox(g, 0.45, 194.5, 0.85, 11.8, gmBronzeMat, bx, mainCz + side * (mainD * 0.5 - 0.72), 0, false);
        }
      }
    }

    const zPiers = 10; // Along Fifth Ave (-X) & Madison Ave (+X) facades
    for (let i = 1; i < zPiers; i++) {
      const pz = mainCz - mainD * 0.5 + 1.0 + (i / zPiers) * (mainD - 2.0);
      for (const side of [-1, 1]) {
        const px = mainCx + side * (mainW * 0.5 - 0.55);
        addBox(g, 1.55, 215.0, 1.55, -0.2, gmMarbleMat, px, pz, Math.PI * 0.25, true);
      }
      const bz = pz + (mainD - 2.0) / (zPiers * 2);
      if (i < zPiers - 1) {
        for (const side of [-1, 1]) {
          addBox(g, 0.85, 194.5, 0.45, 11.8, gmBronzeMat, mainCx + side * (mainW * 0.5 - 0.72), bz, 0, false);
        }
      }
    }

    // --- 3. Iconic Sheer White Marble Mechanical Penthouse Crown (206.5m -> 214.9m!) ---
    addBox(g, mainW - 1.8, 8.0, mainD - 1.8, 206.5, gmBronzeMat, mainCx, mainCz); // Recessed dark louver core
    addParapetRim(g, mainW + 0.6, mainD + 0.6, 212.6, 2.3, 1.8, gmMarbleMat, mainCx, mainCz); // Crisp white marble roof crown at exact 214.9m!

    // --- 4. Grand Revolving-Door Lobby Portals on Fifth Ave Plaza (-X) & Madison Ave (+X) ---
    addGrandRevolvingPortal(g, -51.5, 0.05, -Math.PI * 0.5, 13.6, 8.2, {
      frameMat: gmBronzeMat,
      surroundMat: gmMarbleMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.6,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(g, mainCx + mainW * 0.5 - 1.6, mainCz, Math.PI * 0.5, 11.2, 7.6, {
      frameMat: gmBronzeMat,
      surroundMat: gmMarbleMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.4,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 4B. APPLE FIFTH AVENUE GLASS CUBE (Exact 9.8m x 9.8m x 9.8m Structural Glass Cube)
  //     Exact verified appleCubePlaza coords: (40.763835, -73.972942), rot -28.9°
  //     Draw Calls: 3 DC (appleCrystalGlass, appleStainless, appleWhiteGlow) + 0 DC plaza deck on global stone pool!
  // =========================================================================
  {
    const g = placeAt(40.763835, -73.972942, -0.5044);
    g.name = "Apple_Fifth_Avenue_Glass_Cube";
    g.userData = { heroBin: 0, heroName: "Apple Fifth Avenue Glass Cube" };

    // Ultra-clear low-iron structural crystal glass with sleek reflections & iridescence
    const appleCrystalGlassMat = createImperfectGlassMaterial({
      color: 0xdff4ff,
      emissive: 0xc8e8ff,
      roughness: 0.03,
      metalness: 0.24,
      envMapIntensity: 2.15,
      paneW: 3.27,
      paneH: 9.8,
      rollerWave: 0.35,
      iridescence: 0.56,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
      nightEmissives,
      dayBase: 0.06,
      baseIntensity: 0.38,
      seed: 84.5,
    });

    // Razor-sleek brushed stainless-steel hairline structural glass fin seams, spider clips & skylenses
    const appleStainlessMat = createPatinaMetalMaterial({
      color: 0xf0f4f8,
      roughness: 0.14,
      metalness: 0.92,
      patina: 0.0,
      envMapIntensity: 1.65,
      vertexColors: true,
      seed: 84.6,
    });

    // Pure luminous glowing white subterranean circular staircase well & suspended iconic emblem!
    const appleWhiteGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xf6fbff),
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.08,
      envMapIntensity: 1.10,
      vertexColors: true,
    });
    nightEmissives.push({ mat: appleWhiteGlowMat, dayBase: 0.85, baseIntensity: 1.95 });

    // --- 1. Gleaming White Georgia Marble Fifth Avenue Plaza Deck (0 DC via global street-detail stone pool!) ---
    // Exact plaza span inside Fifth Ave building line (plazaW 23.37m x plazaD 60.84m, zero road clipping!)
    const plazaW = 23.2;
    const plazaD = 59.6;
    addFoundationApron(g, plazaW, plazaD, 0.4, 0, -2.4, 0.04);
    addTintedBox(g, plazaW, 0.32, plazaD, -0.18, sharedPortalStoneMat, 0.4, 0, 0xf3f0e8, false);
    // Flanking white-marble architectural plaza benches along North (59th St) & South (58th St) edges
    for (const bz of [-25.8, 25.8]) {
      addTintedBox(g, 16.0, 0.62, 1.45, 0.14, sharedPortalStoneMat, 0.5, bz, 0xeeeae0, false);
    }
    // Iconic Foster + Partners gleaming mirrored stainless-steel "Skylens" circular light domes on the plaza!
    for (const sz of [-18.5, -12.5, 12.5, 18.5]) {
      for (const sx of [-4.8, 5.4]) {
        addCyl(g, 1.45, 1.55, 0.52, 20, 0.12, appleStainlessMat, sx, sz, true, 0xe8eff5);
        addCyl(g, 1.15, 1.15, 0.08, 18, 0.62, appleWhiteGlowMat, sx, sz, false, 0xeaf4ff);
      }
    }

    // --- 2. Exact 9.8m x 9.8m x 9.8m Crystal Structural Glass Cube (y = 0.14 .. 9.94m) ---
    const cubeS = 9.8;
    const halfS = cubeS * 0.5; // 4.9m
    const baseY = 0.14;
    const topY = baseY + cubeS; // 9.94m
    const glassT = 0.07;

    // 4 Ultra-Clear Monolithic Structural Glass Cube Walls + Structural Glass Roof Slab
    addBox(g, cubeS, cubeS, glassT, baseY, appleCrystalGlassMat, 0, halfS, 0, false);
    addBox(g, cubeS, cubeS, glassT, baseY, appleCrystalGlassMat, 0, -halfS, 0, false);
    addBox(g, glassT, cubeS, cubeS, baseY, appleCrystalGlassMat, halfS, 0, 0, false);
    addBox(g, glassT, cubeS, cubeS, baseY, appleCrystalGlassMat, -halfS, 0, 0, false);
    addBox(g, cubeS, glassT, cubeS, topY - glassT * 0.5, appleCrystalGlassMat, 0, 0, 0, false);

    // Sleek hairline stainless-steel structural glass fin seams (3 panes per side!) & mitered corner rails
    const seamT = 0.065;
    const finD = 0.36;
    for (const cx of [-halfS, halfS]) {
      for (const cz of [-halfS, halfS]) {
        addBox(g, seamT * 1.35, cubeS + 0.04, seamT * 1.35, baseY, appleStainlessMat, cx, cz, 0, true);
      }
      // Top & bottom edge hairline rails along Z
      addBox(g, seamT * 1.3, seamT * 1.3, cubeS + 0.08, topY - seamT, appleStainlessMat, cx, 0, 0, false);
      addBox(g, seamT * 1.3, 0.14, cubeS + 0.08, baseY, appleStainlessMat, cx, 0, 0, false);
    }
    for (const cz of [-halfS, halfS]) {
      // Top & bottom edge hairline rails along X
      addBox(g, cubeS + 0.08, seamT * 1.3, seamT * 1.3, topY - seamT, appleStainlessMat, 0, cz, 0, false);
      addBox(g, cubeS + 0.08, 0.14, seamT * 1.3, baseY, appleStainlessMat, 0, cz, 0, false);
    }
    // 2 vertical structural glass-fin seams per wall (3 monolithic 3.27m glass panels per face!) + roof fin grid
    for (const off of [-cubeS / 6, cubeS / 6]) {
      for (const s of [-1, 1]) {
        addBox(g, seamT, cubeS, finD, baseY, appleStainlessMat, off, s * (halfS - finD * 0.45), 0, true);
        addBox(g, finD, cubeS, seamT, baseY, appleStainlessMat, s * (halfS - finD * 0.45), off, 0, true);
      }
      // Overhead structural roof glass-beam ribs (crossing neatly in 3x3 grid!)
      addBox(g, seamT, 0.34, cubeS - 0.1, topY - 0.34, appleStainlessMat, off, 0, 0, true);
      addBox(g, cubeS - 0.1, 0.34, seamT, topY - 0.34, appleStainlessMat, 0, off, 0, true);
    }
    // Sleek framed frameless-glass doorway mullions facing East (+X, toward GM lobby entrance) & West (-X)
    addBox(g, 0.10, 3.1, 0.10, baseY, appleStainlessMat, halfS + 0.02, -1.15, 0, false);
    addBox(g, 0.10, 3.1, 0.10, baseY, appleStainlessMat, halfS + 0.02, 1.15, 0, false);
    addBox(g, 0.10, 0.10, 2.4, baseY + 3.05, appleStainlessMat, halfS + 0.02, 0, 0, false);

    // --- 3. Illuminated Glowing White Circular Subterranean Staircase Cylinder & Glass Elevator Core ---
    // Glowing sunlit white subterranean atrium floor well directly beneath the crystal cube
    addCyl(g, 3.35, 3.35, 0.12, 28, baseY + 0.02, appleWhiteGlowMat, 0, 0, false);
    // Sleek brushed-stainless circular curb ring framing the subterranean stairwell
    const curbRing = new THREE.Mesh(new THREE.TorusGeometry(3.38, 0.11, 8, 28), appleStainlessMat);
    curbRing.rotation.x = Math.PI * 0.5;
    curbRing.position.set(0, baseY + 0.14, 0);
    g.add(curbRing);

    // Central cylindrical brushed-stainless & luminous white circular glass elevator core
    addCyl(g, 1.12, 1.12, 3.65, 20, baseY + 0.08, appleWhiteGlowMat, 0, 0, false, 0xf2f8ff);
    addCyl(g, 1.18, 1.18, 0.18, 20, baseY + 3.65, appleStainlessMat, 0, 0, true);
    // 4 sleek vertical brushed-stainless elevator guide posts
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      addBox(g, 0.08, 3.7, 0.08, baseY + 0.1, appleStainlessMat, Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0, false);
    }

    // Iconic luminous white spiraling cantilevered glass stair treads encircling the central cylinder!
    const stepsN = 14;
    for (let s = 0; s < stepsN; s++) {
      const ang = (s / stepsN) * Math.PI * 2;
      const sy = baseY + 0.26 + (s / stepsN) * 2.55;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.11, 0.42), appleWhiteGlowMat);
      tread.position.set(Math.cos(ang) * 2.08, sy, -Math.sin(ang) * 2.08);
      tread.rotation.y = ang;
      tread.castShadow = false;
      g.add(tread);
    }
    // Spiral stainless handrail ring floating above the treads
    const stairRail = new THREE.Mesh(new THREE.TorusGeometry(2.96, 0.055, 6, 28), appleStainlessMat);
    stairRail.rotation.x = Math.PI * 0.5;
    stairRail.position.set(0, baseY + 1.15, 0);
    g.add(stairRail);

    // --- 4. Suspended Luminous Glowing White Minimalist Icon Centered Inside the Crystal Cube! ---
    // Iconic sleek glowing white bitten-fruit minimalist silhouette suspended at y = 6.2m, facing Fifth Ave (-X/+X)!
    const iconY = baseY + 6.15;
    const iconShape = new THREE.Shape();
    iconShape.moveTo(0.0, 0.58);
    iconShape.bezierCurveTo(0.32, 0.78, 0.78, 0.70, 0.86, 0.34);
    // Subtle iconic minimalist right-side bite curve
    iconShape.bezierCurveTo(0.62, 0.24, 0.58, -0.14, 0.84, -0.26);
    iconShape.bezierCurveTo(0.76, -0.66, 0.44, -0.96, 0.18, -0.94);
    iconShape.bezierCurveTo(0.08, -0.92, -0.08, -0.92, -0.18, -0.94);
    iconShape.bezierCurveTo(-0.48, -0.96, -0.84, -0.58, -0.88, -0.02);
    iconShape.bezierCurveTo(-0.92, 0.50, -0.54, 0.78, -0.22, 0.70);
    iconShape.bezierCurveTo(-0.10, 0.66, -0.05, 0.60, 0.0, 0.58);
    iconShape.closePath();

    const iconGeo = new THREE.ExtrudeGeometry(iconShape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 14 });
    iconGeo.translate(0, 0, -0.11);
    iconGeo.rotateY(-Math.PI * 0.5); // Faces Fifth Avenue (-X) with iconic bite cleanly on viewer-right (+Z)!
    const iconMesh = new THREE.Mesh(iconGeo, appleWhiteGlowMat);
    iconMesh.position.set(0, iconY, 0);
    iconMesh.castShadow = false;
    g.add(iconMesh);

    // Minimalist tilted glowing white leaf floating cleanly above the cleft
    const leafShape = new THREE.Shape();
    leafShape.moveTo(0.0, 0.0);
    leafShape.quadraticCurveTo(0.04, 0.36, 0.34, 0.44);
    leafShape.quadraticCurveTo(0.32, 0.08, 0.0, 0.0);
    leafShape.closePath();
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.16, bevelEnabled: false, curveSegments: 10 });
    leafGeo.translate(0, 0, -0.08);
    leafGeo.rotateY(-Math.PI * 0.5);
    const leafMesh = new THREE.Mesh(leafGeo, appleWhiteGlowMat);
    leafMesh.position.set(0, iconY + 0.68, -0.02);
    leafMesh.castShadow = false;
    g.add(leafMesh);

    // Twin hairline stainless suspension wires hanging the glowing icon cleanly from the glass roof
    for (const wz of [-0.34, 0.34]) {
      addBox(g, 0.035, topY - (iconY + 0.62), 0.035, iconY + 0.62, appleStainlessMat, 0, wz, 0, false);
    }
  }

  // =========================================================================
  // 5. SOLOW BUILDING (9 West 57th Street, 210.0m — Gordon Bunshaft / SOM, 1974)
  //    + FAMOUS GIANT VERMILION-RED "9" STREET SCULPTURE ON 57TH ST PLAZA!
  //    Verified BIN: 1035071 | obbW 77.31m x obbD 50.52m | rot -29.22°
  //    South (+Z = +25.26m) faces W 57th St; North (-Z = -25.26m) faces W 58th St
  //    Draw Calls: 4 DC (solowTravertine, solowGlass, solowMullion, solowRed9)
  // =========================================================================
  {
    const g = placeAt(40.763836, -73.974936, -0.509978);
    g.name = "Solow_Building_9_W_57th";
    g.userData = { heroBin: 1035071, heroName: "Solow Building (9 West 57th Street)" };

    const solowTravertineMat = createWeatheredStoneMaterial({
      color: 0xf1ebe0, // Sleek cream-white Italian travertine shear end-walls & plaza
      roughness: 0.66,
      metalness: 0.04,
      envMapIntensity: 0.66,
      weathering: 0.36,
      blockW: 2.1,
      blockH: 0.95,
      vertexColors: true,
      seed: 85.1,
    });

    const solowTex = makeFacadeTexture({
      bg: "#161d26",
      win: "#1f2c3a",
      winDeep: "#0e151d",
      mullion: "#2a333e",
      sill: "#202832",
      spandrelTint: "#121820",
      cols: 12,
      rows: 18,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      horizontalBands: true,
      glassVariance: 1.15,
      rainStreaks: 0.16,
      seedOffset: 85,
    });
    const solowEm = makeFacadeTexture({
      lit: "#ffebb8",
      cols: 12,
      rows: 18,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      isEmissive: true,
      seedOffset: 85,
    });
    const solowPbr = makeFacadePbrMap({
      cols: 12,
      rows: 18,
      winW: 0.88,
      winH: 0.72,
      horizontalRibbon: true,
      matRough: 0.24,
      matMetal: 0.78,
      winRough: 0.04,
      winMetal: 0.76,
    });

    const solowGlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: solowTex,
      emissive: 0xffe8b4,
      emissiveMap: solowEm,
      roughnessMap: solowPbr,
      metalnessMap: solowPbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.82,
      paneW: 2.2,
      paneH: 3.8,
      rollerWave: 1.18,
      iridescence: 0.48,
      metricTile: [26.4, 68.4],
      roofMat: solowTravertineMat,
      nightEmissives,
      baseIntensity: 1.18,
      seed: 85.2,
    });

    const solowMullionMat = createPatinaMetalMaterial({
      color: 0x22272f, // Jet-black anodized aluminum structural mullions & crown louvers
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.38,
      vertexColors: true,
      seed: 85.3,
    });

    // Iconic glossy vermilion-red automotive-enamel painted steel for Ivan Chermayeff's giant "9"!
    const solowRed9Mat = new THREE.MeshStandardMaterial({
      color: 0xe82418,
      emissive: new THREE.Color(0x5a0a06),
      emissiveIntensity: 0.06,
      roughness: 0.22,
      metalness: 0.16,
      envMapIntensity: 1.25,
    });
    nightEmissives.push({ mat: solowRed9Mat, dayBase: 0.06, baseIntensity: 0.35 });

    // Strictly inside DoITT X:[-38.6..+38.6], Z:[-25.2..+25.2] (leaves clean 3.4m 57th St plaza for the "9"!)
    const towerW = 73.6; // X in [-36.8 .. +36.8]
    const totalH = 210.0;
    const upperHalfD = 10.6; // Upper sleek slab half-depth (21.2m total depth)
    const baseHalfD = 21.6;  // Dramatic concave ski-slope flare out to +/-21.6m at sidewalk!
    const flareH = 76.0;     // Concave ski-slope curves smoothly from y = 0 up to y = 76m!

    // Exact shared concave ski-slope profile function: half-depth at height y
    const skiHalfD = (y) => {
      if (y >= flareH) return upperHalfD;
      const u = Math.max(0, 1.0 - y / flareH);
      return upperHalfD + (baseHalfD - upperHalfD) * Math.pow(u, 2.35);
    };

    // Foundation apron & full-block sleek cream travertine plaza deck (57th St & 58th St forecourts)
    addFoundationApron(g, 76.6, 50.0, 0, 0);
    addBox(g, 76.4, 0.36, 49.8, -0.22, solowTravertineMat, 0, 0, 0, false);

    // --- 1. Sweeping Concave Obsidian-Black Curtain-Glass "Ski-Slope" Facades (South 57th St & North 58th St!) ---
    const curvedZFn = (t) => skiHalfD(t * totalH);
    // South (W 57th St, +Z) sweeping concave ski-slope curtain wall
    addCurvedGlassWall(g, {
      yBot: 0.0,
      yTop: totalH - 9.0,
      heightSegs: 22,
      radialSegs: 16,
      width: towerW - 4.0,
      zOffsetFn: (t) => curvedZFn(t * ((totalH - 9.0) / totalH)),
      x: 0,
      z: 0,
      rotY: 0,
      mat: solowGlassMat,
    });
    // North (W 58th St, -Z) mirrored sweeping concave ski-slope curtain wall
    addCurvedGlassWall(g, {
      yBot: 0.0,
      yTop: totalH - 9.0,
      heightSegs: 22,
      radialSegs: 16,
      width: towerW - 4.0,
      zOffsetFn: (t) => curvedZFn(t * ((totalH - 9.0) / totalH)),
      x: 0,
      z: 0,
      rotY: Math.PI,
      mat: solowGlassMat,
    });

    // Crisp 3D jet-black curved vertical structural steel mullions tracing the ski-slope sweep on both faces!
    const mulXs = [-30.0, -20.0, -10.0, 0.0, 10.0, 20.0, 30.0];
    const ribSamples = 10;
    for (const mx of mulXs) {
      for (const side of [-1, 1]) {
        for (let k = 0; k < ribSamples; k++) {
          const y0 = (k / ribSamples) * flareH;
          const y1 = ((k + 1) / ribSamples) * flareH;
          addRibStrut(
            g,
            [mx, y0, side * (skiHalfD(y0) + 0.16)],
            [mx, y1, side * (skiHalfD(y1) + 0.16)],
            0.34,
            0.38,
            solowMullionMat,
            false
          );
        }
        // Straight upper mullion rib from flareH up to crown
        addBox(g, 0.34, totalH - flareH - 9.0, 0.36, flareH, solowMullionMat, mx, side * (upperHalfD + 0.14), 0, false);
      }
    }

    // --- 2. Iconic Flanking White-Cream Italian Travertine Curved Shear End-Walls (East +X & West -X!) ---
    const endShape = new THREE.Shape();
    const curvePts = 18;
    // Right (+Z) concave ski-slope edge rising from y = 0 -> totalH
    endShape.moveTo(baseHalfD, 0);
    for (let i = 1; i <= curvePts; i++) {
      const y = (i / curvePts) * flareH;
      endShape.lineTo(skiHalfD(y), y);
    }
    endShape.lineTo(upperHalfD, totalH);
    // Across top roofline
    endShape.lineTo(-upperHalfD, totalH);
    // Left (-Z) concave ski-slope edge descending from totalH -> y = 0
    for (let i = curvePts; i >= 0; i--) {
      const y = (i / curvePts) * flareH;
      endShape.lineTo(-skiHalfD(y), y);
    }
    endShape.closePath();

    const endWallGeo = new THREE.ExtrudeGeometry(endShape, { depth: 2.35, bevelEnabled: false });
    endWallGeo.translate(0, 0, -1.175);
    endWallGeo.rotateY(Math.PI * 0.5);
    for (const ex of [-towerW * 0.5 + 1.15, towerW * 0.5 - 1.15]) {
      const ew = new THREE.Mesh(endWallGeo, solowTravertineMat);
      ew.position.set(ex, 0, 0);
      ew.castShadow = true;
      g.add(ew);
    }

    // --- 3. Sleek Jet-Black Mechanical Crown Penthouse & White Travertine Top Roof Beam (201.0m -> 210.0m) ---
    addBox(g, towerW - 4.4, 8.6, upperHalfD * 2 - 0.2, totalH - 9.0, solowMullionMat, 0, 0);
    addBox(g, towerW, 1.4, upperHalfD * 2 + 0.3, totalH - 1.4, solowTravertineMat, 0, 0); // Exact 210.0m!

    // --- 4. Grand Recessed Lobby Portals on W 57th St (+Z) & W 58th St (-Z) ---
    addGrandRevolvingPortal(g, -9.0, baseHalfD - 0.6, 0, 12.0, 6.2, {
      frameMat: solowMullionMat,
      surroundMat: solowTravertineMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 1.9,
      canopyY: 3.6,
    });
    addGrandRevolvingPortal(g, 0, -(baseHalfD - 0.6), Math.PI, 10.2, 5.8, {
      frameMat: solowMullionMat,
      surroundMat: solowTravertineMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 1.8,
      canopyY: 3.5,
    });

    // --- 5. WORLD-FAMOUS GIANT BRIGHT VERMILION-RED "9" STREET SCULPTURE (Ivan Chermayeff, 1974) ---
    // Standing proudly on the West 57th Street travertine plaza forecourt (X = +6.5m, Z = +23.3m, inside DoITT 25.26m!)
    const nineGroup = new THREE.Group();
    nineGroup.position.set(6.5, 0.14, 23.3);
    g.add(nineGroup);

    // Sleek dark-steel flush base plinth pad under the red "9"
    addBox(nineGroup, 2.2, 0.16, 1.25, 0.0, solowMullionMat, 0.0, 0.0, 0, false);

    // Sculpted 3D extruded bright vermilion-red numeral "9" (3.32m tall x 2.15m wide x 0.86m deep!)
    const nShape = new THREE.Shape();
    const headCy = 2.24;
    const headR = 1.06;
    // Start at right flank of circular head (-14 deg) and sweep CCW around top, left, and bottom of circle to 294 deg
    const aStart = -0.24;
    const aEnd = Math.PI * 2 - 1.12; // ~295.8 deg
    const arcSteps = 26;
    for (let i = 0; i <= arcSteps; i++) {
      const a = aStart + (i / arcSteps) * (aEnd - aStart);
      const px = Math.cos(a) * headR;
      const py = headCy + Math.sin(a) * headR;
      if (i === 0) nShape.moveTo(px, py);
      else nShape.lineTo(px, py);
    }
    // Descending bold diagonal tail down to left foot -> across bottom -> smoothly back up outer right curve
    nShape.lineTo(-0.46, 0.0);
    nShape.lineTo(0.24, 0.0);
    nShape.quadraticCurveTo(0.76, 0.88, Math.cos(aStart) * headR, headCy + Math.sin(aStart) * headR);
    nShape.closePath();

    // Circular counter-hole punched cleanly through the upper loop of the "9"
    const hole = new THREE.Path();
    const holeR = 0.44;
    for (let i = 0; i <= 20; i++) {
      const a = -(i / 20) * Math.PI * 2; // CW hole winding
      const hx = Math.cos(a) * holeR;
      const hy = headCy + Math.sin(a) * holeR;
      if (i === 0) hole.moveTo(hx, hy);
      else hole.lineTo(hx, hy);
    }
    hole.closePath();
    nShape.holes.push(hole);

    const nineGeo = new THREE.ExtrudeGeometry(nShape, {
      depth: 0.86,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 16,
    });
    nineGeo.translate(0, 0, -0.43);
    const nineMesh = new THREE.Mesh(nineGeo, solowRed9Mat);
    nineMesh.position.set(0, 0.16, 0);
    nineMesh.castShadow = true;
    nineGroup.add(nineMesh);
  }

  // =========================================================================
  // 6A. RADIO CITY MUSIC HALL (1260 6th Ave / W 50th St, 35.1m — 1932)
  //     Verified BIN: 1083862 | obbW 70.45m x obbD 60.95m | rot -28.94°
  //     South (+Z = +30.46m) faces W 50th St; North (-Z = -30.49m) faces W 51st St
  //     (West X <= -35.2 abuts 1270 6th Ave BIN 1083861; East X >= +35.3 abuts BIN 1083859)
  //     Draw Calls: 4 DC (rcLimestone, rcFacade, rcBronze, rcNeonMarquee)
  // =========================================================================
  {
    const g = placeAt(40.759826, -73.979276, -0.505085);
    g.name = "Radio_City_Music_Hall";
    g.userData = { heroBin: 1083862, heroName: "Radio City Music Hall" };

    const rcLimestoneMat = createWeatheredStoneMaterial({
      color: 0xe6dfd0, // Classic Rockefeller Center Indiana limestone
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.58,
      weathering: 0.54,
      blockW: 1.75,
      blockH: 0.72,
      vertexColors: true,
      seed: 86.1,
    });

    const rcTex = makeFacadeTexture({
      bg: "#dfd8c8",
      win: "#283340",
      winDeep: "#141c26",
      mullion: "#cec5b2",
      sill: "#eee7d8",
      cols: 10,
      rows: 10,
      winW: 0.42,
      winH: 0.64,
      verticalRibs: true,
      ribWidth: 0.22,
      seedOffset: 86,
    });
    const rcEm = makeFacadeTexture({
      lit: "#ffdf9e",
      cols: 10,
      rows: 10,
      winW: 0.42,
      winH: 0.64,
      isEmissive: true,
      seedOffset: 86,
    });

    const rcFacadeMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: rcTex,
      emissive: 0xffdc98,
      emissiveMap: rcEm,
      roughness: 0.76,
      metalness: 0.06,
      weathering: 0.50,
      metricTile: [24.0, 32.0],
      roofMat: rcLimestoneMat,
      nightEmissives,
      baseIntensity: 0.95,
      seed: 86.2,
    });

    const rcBronzeMat = createPatinaMetalMaterial({
      color: 0xe6c16c, // Art Deco gilded bronze (tints smoothly to deep architectural bronze!)
      roughness: 0.24,
      metalness: 0.84,
      patina: 0.04,
      envMapIntensity: 1.40,
      vertexColors: true,
      seed: 86.3,
    });

    const rcNeonTex = makeRadioCityNeonAtlas();
    const rcNeonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rcNeonTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: rcNeonTex,
      emissiveIntensity: 0.55,
      roughness: 0.26,
      metalness: 0.14,
      envMapIntensity: 0.95,
    });
    nightEmissives.push({ mat: rcNeonMat, dayBase: 0.55, baseIntensity: 2.35 });

    // Strictly inside DoITT X:[-35.0..+35.0], Z:[-30.3..+30.3] (ZERO clipping with 1270 6th Ave or east neighbor!)
    const rcW = 69.8;
    const rcD = 60.4;
    const southZ = rcD * 0.5; // +30.2m (W 50th Street promenade facing 30 Rock!)
    const northZ = -rcD * 0.5; // -30.2m (W 51st Street)

    addFoundationApron(g, rcW, rcD, 0, 0);

    // --- 1. Monumental Indiana Limestone Art Deco Theater Auditorium Block (0m -> 28.5m) ---
    // Polished dark-granite street-level plinth skirt along W 50th & W 51st Streets
    addBox(g, rcW, 3.2, rcD, -0.2, rcLimestoneMat, 0, 0, 0, true, 0x4b4642);
    // Main soaring Art Deco fluted limestone theater volume
    addBox(g, rcW, 25.4, rcD, 3.0, rcFacadeMat, 0, 0);
    // Crisp projecting Art Deco vertical limestone piers marching across the entire W 50th & W 51st St facades!
    for (let px = -33.2; px <= 33.3; px += 5.54) {
      addBox(g, 1.25, 26.2, 0.72, 2.8, rcLimestoneMat, px, southZ + 0.16, 0, true);
      addBox(g, 1.25, 26.2, 0.72, 2.8, rcLimestoneMat, px, northZ - 0.16, 0, true);
    }
    // Stepped Rockefeller Center Art Deco limestone parapet cornice
    addParapetRim(g, rcW + 0.6, rcD + 0.6, 28.2, 2.2, 1.6, rcLimestoneMat, 0, 0);

    // Stepped Art Deco Auditorium Acoustic Roof Vault & Fly-Tower Stagehouse reaching EXACT 35.1m!
    addBox(g, 52.0, 4.6, 44.0, 28.5, rcLimestoneMat, -2.0, 0, 0, true, 0xddd6c6);
    addBox(g, 26.0, 2.4, 34.0, 32.7, rcLimestoneMat, 14.0, 0, 0, true, 0xd8d0c0); // Fly-tower apex = 35.1m!
    addParapetRim(g, 26.4, 34.4, 34.5, 0.6, 0.8, rcBronzeMat, 14.0, 0, 0x5c4a34);

    // --- 2. ICONIC 3 GILDED ART DECO HILDRETH MEIÈRE MEDALLION PLAQUES (Dance, Drama, Song) ---
    // Mounted cleanly proud in front of the fluted W 50th St limestone piers (piers reach southZ + 0.52 -> medallions sit at +0.68..+0.96!)
    for (const mx of [-16.6, 0.0, 16.6]) {
      // Sculpted circular gilded-bronze & dark-enamel relief plaque (100% unbroken in front of piers!)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.85, 0.36, 24), rcBronzeMat);
      rim.rotation.x = Math.PI * 0.5;
      rim.position.set(mx, 18.8, southZ + 0.68);
      rim.userData.tintColor = 0xe8c46e;
      g.add(rim);
      const inner = new THREE.Mesh(new THREE.CylinderGeometry(2.32, 2.32, 0.38, 20), rcBronzeMat);
      inner.rotation.x = Math.PI * 0.5;
      inner.position.set(mx, 18.8, southZ + 0.72);
      inner.userData.tintColor = 0x543f2d;
      g.add(inner);
      // Art Deco sunburst gilded center motif
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.40, 12), rcBronzeMat);
      hub.rotation.x = Math.PI * 0.5;
      hub.position.set(mx, 18.8, southZ + 0.76);
      hub.userData.tintColor = 0xf2cf74;
      g.add(hub);
    }

    // --- 3. WORLD-FAMOUS WRAPAROUND GLOWING ART DECO HORIZONTAL MARQUEE CANOPY (W 50th St!) ---
    // Spans boldly along the W 50th St promenade from the 6th Ave corner junction (X = -34.6 -> +14.2, 48.8m wide!)
    const mqW = 48.8;
    const mqCx = -10.2;
    const mqD = 3.85;
    const mqY = 4.65;
    const mqH = 2.55;

    // Stepped Art Deco gilded-bronze & crimson marquee roof deck + glowing underside soffit!
    addBox(g, mqW + 0.6, 0.32, mqD + 0.35, mqY + mqH, rcBronzeMat, mqCx, southZ + mqD * 0.5, 0, true, 0x4d3c2b);
    addBox(g, mqW + 0.8, 0.22, mqD + 0.45, mqY - 0.22, rcBronzeMat, mqCx, southZ + mqD * 0.5, 0, false, 0xd9b35d);
    // Brightly glowing warm Art Deco incandescent marquee soffit ceiling lighting the entire 50th St sidewalk!
    addTintedBox(g, mqW - 0.8, 0.08, mqD - 0.5, mqY - 0.26, sharedWarmLobbyMat, mqCx, southZ + mqD * 0.5, null, false);

    // Front glowing horizontal neon fascia ("RADIO CITY MUSIC HALL" — Region A of atlas!)
    const mqFrontMesh = new THREE.Mesh(
      makeMappedSignBoxGeo(mqW, mqH, 0.32, 0.182, 0.527, 0.988, 0.976, [4, 5], false),
      rcNeonMat
    );
    mqFrontMesh.position.set(mqCx, mqY + mqH * 0.5, southZ + mqD);
    g.add(mqFrontMesh);

    // Wraparound East & West glowing side marquee returns (Region C of atlas!)
    const mqSideGeo = makeMappedSignBoxGeo(0.32, mqH, mqD, 0.182, 0.024, 0.988, 0.484, [0, 1], false);
    for (const sx of [mqCx - mqW * 0.5 + 0.16, mqCx + mqW * 0.5 - 0.16]) {
      const ms = new THREE.Mesh(mqSideGeo, rcNeonMat);
      ms.position.set(sx, mqY + mqH * 0.5, southZ + mqD * 0.5);
      g.add(ms);
    }

    // --- 4. TOWERING VERTICAL RUBY-RED / WARM-GOLD NEON "RADIO CITY MUSIC HALL" BLADE SIGN! ---
    // Projects proudly outward over W 50th Street near the iconic 50th & 6th Ave corner (X = -32.2, Y = 7.4..32.6m)!
    const bladeX = -32.2;
    const bladeH = 24.6;
    const bladeDepth = 3.2; // Projects 3.2m out over W 50th St sidewalk!
    const bladeY = 7.6;

    // Stepped Art Deco stainless/gilded-bronze structural blade cabinet + glowing neon vertical faces!
    addBox(g, 0.72, bladeH + 1.2, 0.65, bladeY - 0.4, rcBronzeMat, bladeX, southZ + 0.32, 0, true, 0x453528);
    // Art Deco stepped gilded finial crown atop the towering vertical neon blade sign
    addBox(g, 0.96, 0.95, bladeDepth + 0.3, bladeY + bladeH, rcBronzeMat, bladeX, southZ + bladeDepth * 0.5, 0, true, 0xe8c36b);
    addBox(g, 0.64, 1.35, bladeDepth * 0.62, bladeY + bladeH + 0.95, rcBronzeMat, bladeX, southZ + bladeDepth * 0.36, 0, true, 0xe8c36b);
    // Double-sided upright vertically-stacked glowing ruby-red & gold neon blade panels (Region B of atlas!)
    const bladePanel = new THREE.Mesh(
      makeMappedSignBoxGeo(0.82, bladeH, bladeDepth, 0.012, 0.024, 0.164, 0.976, [0, 1], false),
      rcNeonMat
    );
    bladePanel.position.set(bladeX, bladeY + bladeH * 0.5, southZ + bladeDepth * 0.5 + 0.12);
    g.add(bladePanel);
    // Vertical crimson-gold Art Deco nose neon strip on the leading south edge of the blade
    addTintedBox(g, 0.32, bladeH - 0.6, 0.14, bladeY + 0.3, sharedWarmLobbyMat, bladeX, southZ + bladeDepth + 0.16, 0xffd26a, false);

    // --- 5. Gilded Art Deco Grand Lobby Doors along W 50th St beneath the Marquee! ---
    for (const px of [-24.0, -9.5, 5.0]) {
      addGrandRevolvingPortal(g, px, southZ, 0, 10.6, 5.6, {
        frameMat: rcBronzeMat,
        frameTint: 0x4d3a28,
        surroundMat: rcLimestoneMat,
        accentMat: rcBronzeMat,
        accentTint: 0xefc96e,
        style: "deco",
        revolvingCount: 2,
        canopyDepth: 1.6,
        canopyY: 4.2,
      });
    }
    // Stage-door / secondary Art Deco bronze portal on W 51st Street (-Z)
    addGrandRevolvingPortal(g, -12.0, northZ, Math.PI, 8.6, 5.2, {
      frameMat: rcBronzeMat,
      frameTint: 0x4d3a28,
      surroundMat: rcLimestoneMat,
      accentMat: rcBronzeMat,
      accentTint: 0xefc96e,
      style: "deco",
      revolvingCount: 1,
      canopyDepth: 2.0,
      canopyY: 3.7,
    });
  }

  // =========================================================================
  // 6B. 383 MADISON AVENUE (230.1m — David Childs / SOM, 2001)
  //     Verified BIN: 1035404 | obbW 63.87m x obbD 60.25m | rot -28.96°
  //     Full block: West (-X) Madison Ave; East (+X) Vanderbilt Ave;
  //                 South (+Z) E 46th St; North (-Z) E 47th St
  //     Draw Calls: 4 DC (m383Granite, m383Glass, m383Steel, m383Lantern)
  // =========================================================================
  {
    const g = placeAt(40.755479, -73.976729, -0.505525);
    g.name = "Madison_383_SOM";
    g.userData = { heroBin: 1035404, heroName: "383 Madison Avenue" };

    const m383GraniteMat = createWeatheredStoneMaterial({
      color: 0xd0c6b8, // Warm buff-grey Deer Isle granite
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.64,
      weathering: 0.42,
      blockW: 1.9,
      blockH: 0.85,
      vertexColors: true,
      seed: 87.1,
    });

    const m383Tex = makeFacadeTexture({
      bg: "#c4baa9",
      win: "#3f6582",
      winDeep: "#213a4f",
      mullion: "#d5ddd8",
      sill: "#dad2c4",
      spandrelTint: "#6c7680",
      cols: 10,
      rows: 18,
      winW: 0.70,
      winH: 0.68,
      verticalRibs: true,
      ribWidth: 0.15,
      glassVariance: 1.05,
      seedOffset: 87,
    });
    const m383Em = makeFacadeTexture({
      lit: "#ffecbc",
      cols: 10,
      rows: 18,
      winW: 0.70,
      winH: 0.68,
      isEmissive: true,
      seedOffset: 87,
    });
    const m383Pbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.70,
      winH: 0.68,
      matRough: 0.64,
      matMetal: 0.14,
      winRough: 0.06,
      winMetal: 0.66,
    });

    const m383GlassMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: m383Tex,
      emissive: 0xffe8b4,
      emissiveMap: m383Em,
      roughnessMap: m383Pbr,
      metalnessMap: m383Pbr,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.66,
      paneW: 2.3,
      paneH: 3.9,
      rollerWave: 1.04,
      iridescence: 0.36,
      metricTile: [23.0, 70.2],
      roofMat: m383GraniteMat,
      nightEmissives,
      baseIntensity: 1.16,
      seed: 87.2,
    });

    const m383SteelMat = createPatinaMetalMaterial({
      color: 0xe6eef6, // Brushed stainless steel crown ribs, hip spars & spire finial
      roughness: 0.20,
      metalness: 0.88,
      patina: 0.0,
      envMapIntensity: 1.50,
      vertexColors: true,
      seed: 87.3,
    });

    // Glowing faceted crystalline glass-and-steel octagonal crown lantern & pyramidal spire!
    const m383LanternMat = createImperfectGlassMaterial({
      color: 0xf4f8ff,
      emissive: 0xfff0cc,
      roughness: 0.09,
      metalness: 0.44,
      envMapIntensity: 1.68,
      paneW: 2.0,
      paneH: 3.2,
      rollerWave: 0.72,
      iridescence: 0.42,
      nightEmissives,
      dayBase: 0.18,
      baseIntensity: 2.35,
      seed: 87.4,
    });

    // Exact DoITT footprint polygon (full block with NE corner chamfer)
    const m383BasePts = [
      [-31.6, 29.8],
      [31.7, 29.8],
      [31.7, -24.8],
      [26.8, -29.9],
      [-31.6, -29.9],
    ];
    addFoundationShapeApron(g, m383BasePts, 0.22, 0, 0);

    // --- 1. Full-Block Postmodern Granite & Glass Podium Base (0m -> 34.0m) ---
    addPolyExtrude(g, m383BasePts, -0.2, 34.2, m383GlassMat, true);
    // Classical rusticated granite perimeter colonnade piers along Madison Ave (-X), 46th (+Z), 47th (-Z) & Vanderbilt (+X)
    for (let pz = -26.0; pz <= 26.1; pz += 6.5) {
      addBox(g, 1.8, 34.6, 1.8, -0.2, m383GraniteMat, -31.1, pz, 0, true);
      if (pz > -24.0) {
        addBox(g, 1.8, 34.6, 1.8, -0.2, m383GraniteMat, 31.2, pz, 0, true);
      }
    }
    for (let px = -26.0; px <= 26.1; px += 6.5) {
      addBox(g, 1.8, 34.6, 1.8, -0.2, m383GraniteMat, px, 29.3, 0, true);
      addBox(g, 1.8, 34.6, 1.8, -0.2, m383GraniteMat, px, -29.4, 0, true);
    }
    // Bold granite belt cornices at 3rd floor & 8th floor podium setback (y = 14m & y = 34m)
    addParapetRim(g, 64.0, 60.4, 13.6, 1.2, 1.1, m383GraniteMat, 0.05, -0.05);
    addParapetRim(g, 64.2, 60.6, 33.4, 2.4, 1.6, m383GraniteMat, 0.05, -0.05);

    // Grand Madison Avenue (-X) & E 47th St (-Z) Revolving-Door Portals
    addGrandRevolvingPortal(g, -31.6, 0, -Math.PI * 0.5, 13.4, 8.8, {
      frameMat: m383SteelMat,
      surroundMat: m383GraniteMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 2.8,
      canopyY: 4.2,
    });
    addGrandRevolvingPortal(g, 0, -29.9, Math.PI, 10.6, 7.6, {
      frameMat: m383SteelMat,
      surroundMat: m383GraniteMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.4,
      canopyY: 3.9,
    });

    // --- 2. Stepped Lower Chamfered-Square Shaft (34.0m -> 78.0m) ---
    addPolyExtrude(g, makeChamferRectPts(48.0, 48.0, 7.5, 0, 0), 34.0, 44.0, m383GlassMat, true);
    addPolyExtrude(g, makeChamferRectPts(49.2, 49.2, 7.8, 0, 0), 76.6, 2.0, m383GraniteMat, true);

    // --- 3. Iconic Soaring 8-Sided Octagonal Granite & Glass Shaft (78.0m -> 188.0m) ---
    const shaftTiers = [
      { yBot: 78.0, h: 74.0, r: 22.0 }, // 78 -> 152m
      { yBot: 152.0, h: 36.0, r: 18.2 }, // 152 -> 188m
    ];
    for (const st of shaftTiers) {
      addPolyExtrude(g, makeOctagonPts(st.r, Math.PI / 8, 1.0, 1.0, 0, 0), st.yBot, st.h, m383GlassMat, true);
      // 8 sculpted projecting warm-granite octagonal corner pilasters + gleaming brushed-steel accent fins!
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
        const px = Math.cos(a) * st.r;
        const pz = -Math.sin(a) * st.r;
        addBox(g, 2.35, st.h + 1.0, 2.35, st.yBot, m383GraniteMat, px, pz, a, true);
        addBox(g, 0.42, st.h + 1.4, 0.55, st.yBot, m383SteelMat, Math.cos(a) * (st.r + 1.05), -Math.sin(a) * (st.r + 1.05), a, false);
      }
      // Octagonal setback granite crown cornice collar
      addPolyExtrude(g, makeOctagonPts(st.r + 0.9, Math.PI / 8, 1.0, 1.0, 0, 0), st.yBot + st.h - 2.0, 2.4, m383GraniteMat, true);
    }

    // --- 4. WORLD-FAMOUS GLOWING FACETED GLASS-AND-STEEL OCTAGONAL LANTERN SPIRE (188.0m -> 230.1m!) ---
    const lanternR = 14.4;
    const lanternY0 = 188.0;
    const lanternY1 = 208.5;
    const pyrTopY = 222.5;
    const spireTopY = 230.1; // Exact 230.1m!

    // Faceted illuminated octagonal glass drum (188.0m -> 208.5m)
    const drumMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(lanternR, lanternR, lanternY1 - lanternY0, 8),
      m383LanternMat
    );
    drumMesh.rotation.y = Math.PI / 8;
    drumMesh.position.y = (lanternY0 + lanternY1) * 0.5;
    drumMesh.castShadow = true;
    g.add(drumMesh);

    // Faceted illuminated octagonal pyramidal glass lantern roof (208.5m -> 222.5m)
    const pyrMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, lanternR, pyrTopY - lanternY1, 8),
      m383LanternMat
    );
    pyrMesh.rotation.y = Math.PI / 8;
    pyrMesh.position.y = (lanternY1 + pyrTopY) * 0.5;
    pyrMesh.castShadow = true;
    g.add(pyrMesh);

    // Crisp external brushed-steel octagonal exoskeleton ribs, horizontal truss rings & hip spars!
    for (const ry of [193.0, 198.2, 203.4, 208.5]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(lanternR + 0.25, 0.36, 6, 8), m383SteelMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.rotation.z = Math.PI / 8;
      ring.position.y = ry;
      g.add(ring);
    }
    const midPyrRing = new THREE.Mesh(new THREE.TorusGeometry(8.4, 0.30, 6, 8), m383SteelMat);
    midPyrRing.rotation.x = Math.PI * 0.5;
    midPyrRing.rotation.z = Math.PI / 8;
    midPyrRing.position.y = (lanternY1 + pyrTopY) * 0.5;
    g.add(midPyrRing);

    for (let i = 0; i < 8; i++) {
      // Three.js CylinderGeometry(segs=8) with rotation.y=PI/8 places vertices at angle = (i/8)*2PI + PI/8 (from +Z? Wait: x=sin, z=cos!)
      // Let's align exact vertices of CylinderGeometry rotated by PI/8:
      // In CylinderGeometry: vertex k has x = r*sin(theta), z = r*cos(theta), theta = k * 2PI / 8.
      // After rotation.y = PI/8, angle from +Z toward +X is theta + PI/8!
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      // Vertical brushed-steel corner mullion column along the octagonal lantern drum
      addRibStrut(
        g,
        [sx * (lanternR + 0.25), lanternY0, sz * (lanternR + 0.25)],
        [sx * (lanternR + 0.25), lanternY1, sz * (lanternR + 0.25)],
        0.58,
        0.58,
        m383SteelMat,
        true
      );
      // Angled brushed-steel pyramidal hip rib sweeping cleanly to the lantern finial collar!
      addRibStrut(
        g,
        [sx * (lanternR + 0.25), lanternY1, sz * (lanternR + 0.25)],
        [sx * 2.25, pyrTopY, sz * 2.25],
        0.52,
        0.52,
        m383SteelMat,
        true
      );
    }

    // Gleaming stainless-steel finial cap & tapered spire needle reaching EXACT 230.1m!
    addCyl(g, 1.5, 2.4, 1.6, 8, pyrTopY - 0.2, m383SteelMat, 0, 0, true);
    addCyl(g, 0.12, 0.95, spireTopY - (pyrTopY + 1.2), 10, pyrTopY + 1.2, m383SteelMat, 0, 0, true);
  }
}
