import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToLocal } from "../geo/projection.js";
import {
  GRID_ROT,
  WTC_ROT,
  FIDI_WALL_ROT,
  makeFacadeTexture,
  makeFacadePbrMap,
  createImperfectGlassMaterial,
  createWeatheredStoneMaterial,
  createPatinaMetalMaterial,
  createLandmarkContext,
  finalizeLandmarkGroup,
} from "./landmarkKit.js";

function makeHeadlessFallbackTex(rgba = [200, 200, 200, 255]) {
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
 * Jewel-toned 512x512 Neo-Gothic Stained-Glass Atlas for St. Patrick's Cathedral:
 *  - Left half (u in [0, 0.5]): Monumental 12-petal Gothic Rose Window
 *  - Right half (u in [0.5, 1.0]): Tall pointed stained-glass nave/clerestory lancets
 */
function makeStainedGlassTexture() {
  if (typeof document === "undefined") return makeHeadlessFallbackTex([120, 140, 210, 255]);
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#161d2e";
  ctx.fillRect(0, 0, 512, 512);

  // --- LEFT HALF: Gothic Rose Window centered at (128, 256), radius 118 ---
  const cx = 128;
  const cy = 256;
  const R = 118;

  const radGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, R);
  radGrad.addColorStop(0.0, "#ffdd78");
  radGrad.addColorStop(0.28, "#f07c2e");
  radGrad.addColorStop(0.55, "#b82448");
  radGrad.addColorStop(0.82, "#2454c4");
  radGrad.addColorStop(1.0, "#14275c");
  ctx.fillStyle = radGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();

  const petals = 12;
  const palette = ["#2962e0", "#d42b4c", "#ffbe3b", "#229e88", "#6d32b8", "#f07a2c"];
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = ((i + 1) / petals) * Math.PI * 2;
    const aMid = (a0 + a1) * 0.5;
    // Outer jewel petal wedge
    ctx.fillStyle = palette[i % palette.length];
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * 38, cy + Math.sin(a0) * 38);
    ctx.arc(cx, cy, R - 10, a0 + 0.04, a1 - 0.04);
    ctx.lineTo(cx + Math.cos(a1) * 38, cy + Math.sin(a1) * 38);
    ctx.closePath();
    ctx.fill();

    // Inner bright trefoil jewel medallion
    ctx.fillStyle = i % 2 === 0 ? "#ffd466" : "#5cc2ff";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(aMid) * 86, cy + Math.sin(aMid) * 86, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#181d26";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Dark lead spoke lines
    ctx.strokeStyle = "#171c26";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
    ctx.stroke();
  }
  // Concentric dark Gothic lead rings + luminous golden sun core
  for (const [rad, lw] of [[R, 8], [R * 0.72, 4.5], [R * 0.42, 4.5], [22, 4]]) {
    ctx.strokeStyle = "#151a24";
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#ffe58c";
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();

  // --- RIGHT HALF: Tall Pointed Neo-Gothic Lancet Windows (x in [264..504]) ---
  const lancetCols = 2;
  const lx0 = 264;
  const lw = 114;
  for (let k = 0; k < lancetCols; k++) {
    const x = lx0 + k * 124;
    const g = ctx.createLinearGradient(x, 20, x, 496);
    g.addColorStop(0.0, "#ffce54");
    g.addColorStop(0.22, "#c82648");
    g.addColorStop(0.55, "#2458cc");
    g.addColorStop(0.82, "#1f8c84");
    g.addColorStop(1.0, "#2d4c9c");
    ctx.fillStyle = g;
    ctx.fillRect(x + 8, 22, lw - 16, 468);

    // Warm golden diamond leaded tracery medallions down the lancet
    for (let row = 0; row < 6; row++) {
      const my = 72 + row * 72;
      ctx.fillStyle = row % 2 === 0 ? "#ffd466" : "#ff8552";
      ctx.beginPath();
      ctx.moveTo(x + lw * 0.5, my - 20);
      ctx.lineTo(x + lw * 0.5 + 22, my);
      ctx.lineTo(x + lw * 0.5, my + 20);
      ctx.lineTo(x + lw * 0.5 - 22, my);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#171d28";
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    // Crisp leaded border frame & cross muntins
    ctx.strokeStyle = "#161b24";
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

/**
 * Clean, colorful 1024x1024 procedural Times Square Media Billboard Atlas (4x2 = 8 panels).
 * Tasteful NYC theater/news/brand geometric graphic screens with crisp typography blocks,
 * luminous gradients, and clean mipmapping so Times Square glows effortlessly day & night.
 */
function makeBillboardTexture() {
  if (typeof document === "undefined") return makeHeadlessFallbackTex([220, 140, 120, 255]);
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#12161f";
  ctx.fillRect(0, 0, 1024, 1024);

  const pw = 256;
  const ph = 512;

  function drawPanel(col, row, drawFn) {
    const x0 = col * pw;
    const y0 = row * ph;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + 6, y0 + 6, pw - 12, ph - 12);
    ctx.clip();
    drawFn(x0 + 6, y0 + 6, pw - 12, ph - 12);
    // Subtle crisp LED matrix scanline texture
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    for (let sy = y0 + 6; sy < y0 + ph - 6; sy += 6) {
      ctx.fillRect(x0 + 6, sy, pw - 12, 1.2);
    }
    ctx.restore();
    // Thin architectural dark bezel border
    ctx.strokeStyle = "#181d28";
    ctx.lineWidth = 8;
    ctx.strokeRect(x0 + 4, y0 + 4, pw - 8, ph - 8);
  }

  // Panel 0: BROADWAY Musical Marquee (Crimson + Art Deco Gold Spotlights)
  drawPanel(0, 0, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#8f1328");
    g.addColorStop(0.55, "#c41e3a");
    g.addColorStop(1, "#4a0a18");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Art Deco golden rays
    ctx.fillStyle = "rgba(255,214,102,0.22)";
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.5, y + h * 0.62);
      const a0 = -Math.PI * 0.92 + i * 0.27;
      ctx.lineTo(x + w * 0.5 + Math.cos(a0) * 360, y + h * 0.62 + Math.sin(a0) * 360);
      ctx.lineTo(x + w * 0.5 + Math.cos(a0 + 0.12) * 360, y + h * 0.62 + Math.sin(a0 + 0.12) * 360);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#ffd966";
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);

    ctx.fillStyle = "#ffe58f";
    ctx.font = "900 34px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("BROADWAY", x + w * 0.5, y + 108);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 22px sans-serif";
    ctx.fillText("THE MUSICAL", x + w * 0.5, y + 150);

    // Stylized geometric stage medallion
    ctx.fillStyle = "#ffcb47";
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.58, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7a1024";
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h * 0.58, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff5d1";
    ctx.font = "800 28px sans-serif";
    ctx.fillText("LIVE", x + w * 0.5, y + h * 0.58 + 10);

    ctx.fillStyle = "#ffd966";
    ctx.fillRect(x + 28, y + h - 86, w - 56, 46);
    ctx.fillStyle = "#4a0a18";
    ctx.font = "900 22px sans-serif";
    ctx.fillText("TONIGHT 8PM", x + w * 0.5, y + h - 55);
  });

  // Panel 1: NYC 24/7 News & Finance Ticker (Cerulean + Electric Cyan + Gold Ticker)
  drawPanel(1, 0, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "#0b3b75");
    g.addColorStop(0.5, "#1565c0");
    g.addColorStop(1, "#08244a");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Geometric globe rings
    ctx.strokeStyle = "rgba(110,218,255,0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + 235, 76, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + 235, 76, 30, 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + 235, 34, 76, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#e63946";
    ctx.fillRect(x + 18, y + 28, w - 36, 44);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NYC LIVE", x + w * 0.5, y + 59);

    ctx.fillStyle = "#7ce8ff";
    ctx.font = "800 32px sans-serif";
    ctx.fillText("GLOBAL", x + w * 0.5, y + 124);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 20px sans-serif";
    ctx.fillText("MARKETS • NEWS", x + w * 0.5, y + 154);

    // Ticker bands
    ctx.fillStyle = "#ffbe3b";
    ctx.fillRect(x, y + h - 126, w, 40);
    ctx.fillStyle = "#0a1d38";
    ctx.font = "900 20px sans-serif";
    ctx.fillText("NASDAQ  ▲ +1.84%", x + w * 0.5, y + h - 99);

    ctx.fillStyle = "#1cd496";
    ctx.fillRect(x, y + h - 76, w, 36);
    ctx.fillStyle = "#05241a";
    ctx.font = "900 18px sans-serif";
    ctx.fillText("MANHATTAN 24/7", x + w * 0.5, y + h - 52);
  });

  // Panel 2: Modernist Fashion & Arts (Coral Magenta -> Luminous Amber)
  drawPanel(2, 0, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "#d81b60");
    g.addColorStop(0.55, "#ff5c58");
    g.addColorStop(1, "#ffab40");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Bold Swiss modernist diagonal bands & circles
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.arc(x + w * 0.78, y + h * 0.34, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + 20, y + 54, w - 40, 12);
    ctx.fillRect(x + 20, y + 360, w - 40, 8);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 44px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FIFTH", x + w * 0.5, y + 148);
    ctx.fillText("AVENUE", x + w * 0.5, y + 198);

    ctx.fillStyle = "#211026";
    ctx.fillRect(x + 26, y + 240, w - 52, 82);
    ctx.fillStyle = "#ffe5ec";
    ctx.font = "800 24px sans-serif";
    ctx.fillText("NEW SEASON", x + w * 0.5, y + 278);
    ctx.font = "700 18px sans-serif";
    ctx.fillText("NEW YORK CITY", x + w * 0.5, y + 306);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 22px sans-serif";
    ctx.fillText("DESIGN • CULTURE", x + w * 0.5, y + 422);
  });

  // Panel 3: Emerald & Gold Times Square Icon Screen
  drawPanel(3, 0, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#0b5c5b");
    g.addColorStop(0.5, "#159a8c");
    g.addColorStop(1, "#0a3346");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Stylized Manhattan skyline bars
    const heights = [62, 118, 86, 165, 132, 92, 144, 76];
    const bw = (w - 36) / heights.length;
    ctx.fillStyle = "#ffe184";
    heights.forEach((bh, idx) => {
      ctx.fillRect(x + 18 + idx * bw + 3, y + h - 38 - bh, bw - 6, bh);
    });
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 36px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TIMES SQ", x + w * 0.5, y + 104);
    ctx.fillStyle = "#c4fff4";
    ctx.font = "700 20px sans-serif";
    ctx.fillText("CROSSROADS OF", x + w * 0.5, y + 146);
    ctx.fillText("THE WORLD", x + w * 0.5, y + 174);
  });

  // Panel 4: Royal Violet Theater Spectacular
  drawPanel(0, 1, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#3b1768");
    g.addColorStop(0.5, "#6a28a8");
    g.addColorStop(1, "#1e0c42");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    ctx.fillStyle = "#ffcf4d";
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + 185, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3b1768";
    ctx.font = "900 36px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("SHOW", x + w * 0.5, y + 196);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 30px sans-serif";
    ctx.fillText("MIDTOWN", x + w * 0.5, y + 322);
    ctx.fillStyle = "#ffe38e";
    ctx.font = "700 22px sans-serif";
    ctx.fillText("SYMPHONY & ARTS", x + w * 0.5, y + 362);
    ctx.fillStyle = "#ffcf4d";
    ctx.fillRect(x + 32, y + 408, w - 64, 44);
    ctx.fillStyle = "#290d4a";
    ctx.font = "900 20px sans-serif";
    ctx.fillText("BOX OFFICE OPEN", x + w * 0.5, y + 437);
  });

  // Panel 5: Classic Red & White Iconic Brand Wave
  drawPanel(1, 1, (x, y, w, h) => {
    ctx.fillStyle = "#d61f2c";
    ctx.fillRect(x, y, w, h);

    // Sweeping clean white geometric ribbon
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(x, y + h * 0.58);
    ctx.bezierCurveTo(x + w * 0.35, y + h * 0.44, x + w * 0.65, y + h * 0.72, x + w, y + h * 0.54);
    ctx.lineTo(x + w, y + h * 0.68);
    ctx.bezierCurveTo(x + w * 0.65, y + h * 0.84, x + w * 0.35, y + h * 0.58, x, y + h * 0.72);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 42px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NEW", x + w * 0.5, y + 120);
    ctx.fillText("YORK", x + w * 0.5, y + 168);

    ctx.fillStyle = "#ffd6d9";
    ctx.font = "700 20px sans-serif";
    ctx.fillText("42ND ST & BROADWAY", x + w * 0.5, y + 216);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 24px sans-serif";
    ctx.fillText("CLASSIC ICON", x + w * 0.5, y + h - 56);
  });

  // Panel 6: Crisp Azure / Cyan Tech & Architecture Showcase
  drawPanel(2, 1, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#0288d1");
    g.addColorStop(0.55, "#26c6da");
    g.addColorStop(1, "#006978");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Geometric isometric prism graphic
    const cx = x + w * 0.5;
    const cy = y + 210;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 68);
    ctx.lineTo(cx + 62, cy - 32);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx - 62, cy - 32);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#b2ebf2";
    ctx.beginPath();
    ctx.moveTo(cx - 62, cy - 32);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx, cy + 74);
    ctx.lineTo(cx - 62, cy + 38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#004d66";
    ctx.beginPath();
    ctx.moveTo(cx + 62, cy - 32);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx, cy + 74);
    ctx.lineTo(cx + 62, cy + 38);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 32px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FUTURE", x + w * 0.5, y + 86);
    ctx.fillStyle = "#042636";
    ctx.fillRect(x + 22, y + 340, w - 44, 52);
    ctx.fillStyle = "#9cf6ff";
    ctx.font = "800 22px sans-serif";
    ctx.fillText("DIGITAL STUDIO", x + w * 0.5, y + 373);
    ctx.fillStyle = "#c8ff52";
    ctx.fillRect(x + 36, y + 418, w - 72, 16);
  });

  // Panel 7: Midnight Gold New Year's Celebration Screen
  drawPanel(3, 1, (x, y, w, h) => {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "#101a38");
    g.addColorStop(0.5, "#1b2e60");
    g.addColorStop(1, "#0b1228");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    // Golden champagne rings
    ctx.strokeStyle = "rgba(255,216,107,0.55)";
    ctx.lineWidth = 3;
    for (const [bx, by, br] of [[68, 120, 26], [176, 148, 34], [92, 342, 42], [178, 376, 22]]) {
      ctx.beginPath();
      ctx.arc(x + bx, y + by, br, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = "#ffd86b";
    ctx.font = "900 44px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("NYC", x + w * 0.5, y + 226);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 26px sans-serif";
    ctx.fillText("ONE TIMES SQ", x + w * 0.5, y + 272);
    ctx.fillStyle = "#ffd86b";
    ctx.fillRect(x + 36, y + 412, w - 72, 38);
    ctx.fillStyle = "#101a38";
    ctx.font = "900 20px sans-serif";
    ctx.fillText("CELEBRATE", x + w * 0.5, y + 438);
  });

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
 * Maps a BoxGeometry's front/back faces cleanly onto one of the 8 panels (col 0..3, row 0..1)
 * in the 4x2 Times Square billboard atlas, while thin edges map to the dark cabinet bezel.
 */
function makeBillboardBoxGeo(w, h, d, panelIdx) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute("uv");
  const col = panelIdx % 4;
  const row = Math.floor(panelIdx / 4) % 2;
  // Three.js UV v=1 is canvas top, v=0 is canvas bottom
  const u0 = col * 0.25 + 0.008;
  const u1 = (col + 1) * 0.25 - 0.008;
  const v1 = 1.0 - row * 0.5 - 0.008;
  const v0 = 1.0 - (row + 1) * 0.5 + 0.008;

  // BoxGeometry has 6 faces * 4 vertices = 24 vertices:
  // 0..3:+X, 4..7:-X, 8..11:+Y, 12..15:-Y, 16..19:+Z(front), 20..23:-Z(back)
  for (let face = 0; face < 6; face++) {
    const base = face * 4;
    if (face === 4 || face === 5) {
      uv.setXY(base + 0, u0, v1);
      uv.setXY(base + 1, u1, v1);
      uv.setXY(base + 2, u0, v0);
      uv.setXY(base + 3, u1, v0);
    } else {
      // Dark cabinet bezel corner
      for (let k = 0; k < 4; k++) uv.setXY(base + k, 0.003, 0.997);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Build all 29 Pure-Code 1:1 Hero Manhattan Architectural Landmarks
 * (Upgraded with real-world glass imperfections, weathered stone & patina metal shaders
 * via shared `./landmarkKit.js`, tightly batched per material with exact XZ boundsCenter /
 * boundsRadius for dynamic shadow culling, and extensible via optional `extraBuilders`!)
 * Returns { group, update(time, nightFactor), ctx, nightEmissives }
 */
export function buildHeroLandmarks(sampleTerrain, extraBuilders = [], options = {}) {
  const maxAnisoCap = Math.max(1, Math.min(16, Math.round(Number(options?.maxAnisotropy) || 8)));
  const group = new THREE.Group();
  group.name = "HeroLandmarks";

  const nightEmissives = []; // { mat, baseIntensity, dayBase?, pulse?, colorCycle?, nightOnly? }
  const ctx = createLandmarkContext(sampleTerrain, group, nightEmissives);
  const {
    sampleSidewalk,
    placeAt,
    addBox,
    addTintedBox,
    addParapetRim,
    makeSemicircularArchGeo,
    makePointedArchGeo,
    addRibStrut,
    sharedPortalStoneMat,
    sharedWarmLobbyMat,
    sharedPortalGlassMat,
    addFoundationApron,
    addFoundationCylApron,
    addFoundationShapeApron,
    addGrandRevolvingPortal,
    addClassicalMonumentSteps,
    textures,
  } = ctx;

  // Shared 512x1024 procedural architectural facade textures (zero external images, mipmapped!)
  const { decoTex, decoEm } = textures;

  // Dedicated tiled glass textures for One WTC shaft (preserves clean 1x1 repeat on ctx.textures.glassTex!)
  const owtcGlassTex = makeFacadeTexture({
    bg: "#b8d4ea",
    win: "#6495ba",
    winDeep: "#3d6b8e",
    mullion: "#dceaf5",
    sill: "#d8e8f5",
    cols: 10,
    rows: 20,
    winW: 0.84,
    winH: 0.78,
    horizontalBands: true,
    seedOffset: 2,
  });
  const owtcGlassEm = makeFacadeTexture({
    lit: "#e0f2ff",
    cols: 10,
    rows: 20,
    winW: 0.84,
    winH: 0.78,
    isEmissive: true,
    seedOffset: 2,
  });
  owtcGlassTex.repeat.set(4, 8);
  owtcGlassEm.repeat.set(4, 8);

  const billboardTex = makeBillboardTexture();

  // =========================================================================
  // 1. EMPIRE STATE BUILDING (350 5th Ave — Exact 443.2m Total!)
  // =========================================================================
  {
    const esb = placeAt(40.7484405, -73.9856644, GRID_ROT);
    esb.name = "Empire_State_Building";
    esb.userData = { heroBin: 1015862, heroName: "Empire State Building" };

    const trimMat = createWeatheredStoneMaterial({ color: 0xe8e0cf, roughness: 0.80, metalness: 0.04, weathering: 0.56, seed: 1.1 });
    const limestoneMat = createWeatheredStoneMaterial({
      color: 0xffffff,
      map: decoTex,
      emissive: 0xffe1a6,
      emissiveMap: decoEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.62,
      metricTile: [22, 46],
      roofMat: trimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 1.2,
    });

    // Brushed Art Deco stainless-steel racing fins, mooring mast & spire gleam under PMREM sky IBL
    const chromeMat = createPatinaMetalMaterial({ color: 0xe8eff6, roughness: 0.22, metalness: 0.84, patina: 0.0, envMapIntensity: 1.38, seed: 1.3 });
    const crownLedMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd0,
      emissive: new THREE.Color(0xffb85c),
      emissiveIntensity: 0.0,
      roughness: 0.34,
      metalness: 0.28,
      envMapIntensity: 0.90,
    });
    nightEmissives.push({ mat: crownLedMat, baseIntensity: 1.85, colorCycle: true, nightOnly: true });

    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff2c1a, emissive: 0xff2211, emissiveIntensity: 0.35, roughness: 0.20, metalness: 0.10, envMapIntensity: 1.0 });
    nightEmissives.push({ mat: beaconMat, dayBase: 0.35, baseIntensity: 3.4, pulse: 2.0 });

    // 5-story Indiana limestone base (126m along 34th St x 59m along 5th Ave) + terrace parapet
    addBox(esb, 126, 24, 59, -2, limestoneMat);
    addParapetRim(esb, 126.4, 59.4, 21.8, 1.8, 1.6, trimMat);

    // Lower terraced podium body with Art Deco corner notches (22m -> 84m)
    addBox(esb, 100, 62, 48, 22, limestoneMat);
    addBox(esb, 108, 56, 36, 22, limestoneMat); // Recessed-corner stepped wings
    addParapetRim(esb, 100.4, 48.4, 83.6, 1.8, 1.5, trimMat);

    // Main shaft with unmistakable Art Deco corner notches & stepped side wings (84m -> 290m)
    addBox(esb, 60, 206, 38, 84, limestoneMat);
    addBox(esb, 84, 152, 24, 84, limestoneMat); // Lower side wings -> 236m
    addParapetRim(esb, 84.4, 24.4, 235.6, 1.8, 1.2, trimMat);
    addBox(esb, 72, 186, 30, 84, limestoneMat); // Upper side wings -> 270m
    addParapetRim(esb, 72.4, 30.4, 269.6, 1.8, 1.2, trimMat);
    // Fine Art Deco stepped corner buttress notches on main shaft
    for (const sx of [-28, 28]) {
      for (const sz of [-17.5, 17.5]) {
        addBox(esb, 6.2, 172, 4.6, 84, trimMat, sx, sz);
      }
    }
    addParapetRim(esb, 60.4, 38.4, 289.6, 1.8, 1.3, trimMat);

    // Vertical brushed stainless-steel Art Deco racing fins along all 4 faces
    for (const sx of [-20, -10, 0, 10, 20]) {
      addBox(esb, 1.15, 208, 39.2, 84, chromeMat, sx, 0);
    }
    for (const sz of [-11, 0, 11]) {
      addBox(esb, 61.2, 208, 1.15, 84, chromeMat, 0, sz);
    }

    // 72nd - 81st floor setback (290m -> 319m) + LED crown wash rings
    addBox(esb, 46, 29.5, 32, 290, limestoneMat);
    addBox(esb, 47.4, 2.2, 33.4, 317.2, crownLedMat);

    // Detailed 86th floor Observation Deck Terrace & Promenade Rail (319.5m -> 323.2m)
    addBox(esb, 48.6, 2.4, 34.6, 319.5, trimMat);
    addParapetRim(esb, 48.2, 34.2, 321.9, 1.4, 0.7, chromeMat);
    for (const sx of [-22, -14, -7, 0, 7, 14, 22]) {
      addBox(esb, 0.55, 1.6, 0.55, 321.9, chromeMat, sx, 16.8);
      addBox(esb, 0.55, 1.6, 0.55, 321.9, chromeMat, sx, -16.8);
    }

    // 86th - 102nd floor stepped upper crown tower (322m -> 373m)
    addBox(esb, 32, 44, 24, 322, limestoneMat);
    addBox(esb, 33.4, 2.6, 25.4, 364, crownLedMat);
    addParapetRim(esb, 32.4, 24.4, 366, 1.4, 1.0, trimMat);
    addBox(esb, 22, 12.5, 18, 366, trimMat);
    addBox(esb, 23.0, 2.0, 19.0, 376.5, crownLedMat);

    // Crisp 102nd floor cylindrical chrome-and-glass Mooring Mast (373m -> 384m)
    const mastCore = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 8.6, 11.5, 20), chromeMat);
    mastCore.position.y = 378.8;
    esb.add(mastCore);
    // 102nd-floor observation window ring + vertical Art Deco mast fins
    const mastWinRing = new THREE.Mesh(new THREE.CylinderGeometry(7.25, 7.65, 2.6, 20), crownLedMat);
    mastWinRing.position.y = 381.0;
    esb.add(mastWinRing);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 11.5, 1.4), chromeMat);
      fin.position.set(Math.sin(a) * 7.6, 378.8, Math.cos(a) * 7.6);
      fin.rotation.y = a;
      esb.add(fin);
    }

    // Graceful tapered Broadcast Spire with collar rings reaching EXACT 443.2m!
    const antBase = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 5.4, 16, 16), chromeMat);
    antBase.position.y = 392.5;
    esb.add(antBase);
    for (const cy of [401, 412, 424]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.2 - (cy - 401) * 0.08, 3.2 - (cy - 401) * 0.08, 1.2, 14), chromeMat);
      collar.position.y = cy;
      esb.add(collar);
    }
    const antMid = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 2.3, 24, 12), crownLedMat);
    antMid.position.y = 412.5;
    esb.add(antMid);
    const antTip = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.88, 18.7, 10), chromeMat);
    antTip.position.y = 433.85;
    esb.add(antTip);

    // Top FAA red aviation beacon reaching exact 443.2m
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 10), beaconMat);
    beacon.position.y = 441.9;
    esb.add(beacon);

    // Dark-granite foundation apron (-2.40m..+0.05m) flush at +0.44m Fifth Ave sidewalk
    addFoundationApron(esb, 126, 59, 0, 0);

    // Fifth Avenue Grand 3-Story Art Deco Recessed Limestone & Brushed-Stainless Lobby Portal!
    const esbFifth = addGrandRevolvingPortal(esb, 63.0, 0, Math.PI * 0.5, 18.6, 13.8, {
      frameMat: chromeMat,
      surroundMat: trimMat,
      accentMat: chromeMat,
      accentTint: 0xd9b86c,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.8,
      canopyY: 4.35,
    });
    // Iconic Empire State 3-story vertical Art Deco stainless fluted fins & tiered setback limestone crown!
    for (const fx of [-6.8, -3.4, 0, 3.4, 6.8]) {
      addTintedBox(esbFifth, 0.24, 8.6, 0.48, 4.9, chromeMat, fx, 1.48, null, false);
    }
    addTintedBox(esbFifth, 12.6, 1.45, 2.0, 13.8, trimMat, 0, 1.0, null, true);
    addTintedBox(esbFifth, 8.2, 0.95, 1.85, 15.25, trimMat, 0, 0.92, null, true);
    addTintedBox(esbFifth, 6.8, 0.32, 0.22, 14.35, chromeMat, 0, 2.02, 0xd9b86c, false);

    // 34th Street (North) & 33rd Street (South) Grand Art Deco Lobby Entrances
    addGrandRevolvingPortal(esb, 0, -29.5, Math.PI, 11.6, 9.0, {
      frameMat: chromeMat,
      surroundMat: trimMat,
      accentMat: chromeMat,
      accentTint: 0xd9b86c,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 3.85,
    });
    addGrandRevolvingPortal(esb, 0, 29.5, 0, 11.6, 9.0, {
      frameMat: chromeMat,
      surroundMat: trimMat,
      accentMat: chromeMat,
      accentTint: 0xd9b86c,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 3.85,
    });
  }

  // =========================================================================
  // 2. ONE WORLD TRADE CENTER (541.3m EXACT!) + 9/11 MEMORIAL POOLS & PLAZA
  // =========================================================================
  {
    const owtc = placeAt(40.712742, -74.013382, WTC_ROT);
    owtc.name = "One_World_Trade_Center";
    owtc.userData = { heroBin: 1087842, heroName: "One World Trade Center" };

    // Luminous prismatic glass-fin podium & blue-silver chamfered glass curtain with real-world imperfections
    const podiumMat = createImperfectGlassMaterial({
      color: 0xc8dced,
      roughness: 0.09,
      metalness: 0.56,
      envMapIntensity: 1.60,
      paneW: 2.2,
      paneH: 4.0,
      rollerWave: 0.88,
      iridescence: 0.36,
      seed: 2.1,
    });
    const glassMat = createImperfectGlassMaterial({
      color: 0xc8e2f6,
      map: owtcGlassTex,
      emissive: 0xd2ecff,
      emissiveMap: owtcGlassEm,
      roughness: 0.07,
      metalness: 0.60,
      envMapIntensity: 1.72,
      paneW: 1.8,
      paneH: 3.6,
      rollerWave: 1.15,
      iridescence: 0.44,
      nightEmissives,
      baseIntensity: 1.05,
      seed: 2.2,
    });

    const steelMat = createPatinaMetalMaterial({ color: 0xeaf1f8, roughness: 0.22, metalness: 0.84, patina: 0.0, envMapIntensity: 1.38, seed: 2.3 });
    const ringGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x98d8ff),
      emissiveIntensity: 0.15,
      roughness: 0.20,
      metalness: 0.28,
      envMapIntensity: 1.15,
    });
    nightEmissives.push({ mat: ringGlowMat, dayBase: 0.15, baseIntensity: 2.35 });

    // 61m x 61m cubic podium (0 -> 56.7m) with sculpted prismatic vertical glass fins!
    addBox(owtc, 60.4, 58.7, 60.4, -2, podiumMat);
    addBox(owtc, 61.6, 2.2, 61.6, 54.6, steelMat); // Crisp podium transition cornice
    for (let i = -24; i <= 24; i += 4) {
      addBox(owtc, 1.1, 44, 1.4, 10.5, steelMat, i, 30.6);
      addBox(owtc, 1.1, 44, 1.4, 10.5, steelMat, i, -30.6);
      addBox(owtc, 1.4, 44, 1.1, 10.5, steelMat, 30.6, i);
      addBox(owtc, 1.4, 44, 1.1, 10.5, steelMat, -30.6, i);
    }

    // Exact mathematical 8-triangular-face chamfered prism (y = 56.7m -> 415.0m)
    const y0 = 56.7, y1 = 415.0;
    const sB = 30.5;
    const rT = 32.3;
    const B = [
      new THREE.Vector3( sB, y0,  sB),
      new THREE.Vector3( sB, y0, -sB),
      new THREE.Vector3(-sB, y0, -sB),
      new THREE.Vector3(-sB, y0,  sB),
    ];
    const T = [
      new THREE.Vector3( rT, y1,  0),
      new THREE.Vector3(  0, y1, -rT),
      new THREE.Vector3(-rT, y1,  0),
      new THREE.Vector3(  0, y1,  rT),
    ];

    const pos = [];
    const uv = [];
    function pushTri(a, b, c, uA, vA, uB, vB, uC, vC) {
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      uv.push(uA, vA, uB, vB, uC, vC);
    }
    for (let i = 0; i < 4; i++) {
      const iNext = (i + 1) % 4;
      const iPrev = (i + 3) % 4;
      pushTri(B[i], B[iNext], T[i], 0, 0, 1, 0, 0.5, 1);
      pushTri(T[iPrev], B[i], T[i], 0, 1, 0.5, 0, 1, 1);
    }
    const owtcGeo = new THREE.BufferGeometry();
    owtcGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    owtcGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    owtcGeo.computeVertexNormals();
    const owtcShaft = new THREE.Mesh(owtcGeo, glassMat);
    owtcShaft.castShadow = true;
    owtcShaft.receiveShadow = true;
    owtc.add(owtcShaft);

    // Clean bright roof deck cap at 415m (steelMat, never showing windows on roof!)
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([
        T[0].x, T[0].y, T[0].z, T[1].x, T[1].y, T[1].z, T[2].x, T[2].y, T[2].z,
        T[0].x, T[0].y, T[0].z, T[2].x, T[2].y, T[2].z, T[3].x, T[3].y, T[3].z,
      ], 3)
    );
    capGeo.computeVertexNormals();
    owtc.add(new THREE.Mesh(capGeo, steelMat));

    // Crisp silver stainless-steel corner arris ribs along all 8 face seams
    const ribGeo = new THREE.CylinderGeometry(0.6, 0.6, 1, 6);
    const addEdgeRib = (a, b) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const m = new THREE.Mesh(ribGeo, steelMat);
      m.scale.set(1, len, 1);
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      owtc.add(m);
    };
    for (let i = 0; i < 4; i++) {
      const iNext = (i + 1) % 4;
      addEdgeRib(B[i], T[i]);
      addEdgeRib(B[iNext], T[i]);
      addEdgeRib(T[i], T[iNext]);
    }

    // Communication Ring, terraced spire collar & 124m Spire reaching EXACT 541.3m!
    const commRing = new THREE.Mesh(new THREE.TorusGeometry(19.5, 2.2, 10, 32), ringGlowMat);
    commRing.rotation.x = Math.PI * 0.5;
    commRing.position.y = 421.5;
    owtc.add(commRing);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.5, 1.1), steelMat);
      brace.position.set(Math.cos(a) * 19.5, 417.5, Math.sin(a) * 19.5);
      owtc.add(brace);
    }

    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 11.4, 26, 16), steelMat);
    spireBase.position.y = 428;
    owtc.add(spireBase);
    const spireMain = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 3.7, 100.3, 14), steelMat);
    spireMain.position.y = 491.15;
    owtc.add(spireMain);

    // Glowing spire beacon cap at 541.3m
    const wtcBeacon = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 5.0, 16), ringGlowMat);
    wtcBeacon.position.y = 538.8;
    owtc.add(wtcBeacon);

    // Dark-granite foundation apron (-2.40m..+0.05m) & triple glass-and-steel double-height lobbies
    addFoundationApron(owtc, 60.4, 60.4, 0, 0);
    addGrandRevolvingPortal(owtc, 0, -30.2, Math.PI, 16.0, 10.0, {
      frameMat: steelMat,
      surroundMat: podiumMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(owtc, 0, 30.2, 0, 16.0, 10.0, {
      frameMat: steelMat,
      surroundMat: podiumMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(owtc, -30.2, 0, -Math.PI * 0.5, 13.4, 9.6, {
      frameMat: steelMat,
      surroundMat: podiumMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.0,
    });

    // 9/11 Memorial Twin Reflecting Pools + Cascading Water Ledges + Memorial Oak Plaza!
    // Batched in ONE single group (3 draw calls total for both pools + plaza + ~40 oak trees!)
    const memMid = placeAt(40.71152, -74.01323, WTC_ROT);
    memMid.name = "Memorial_Pools_911";
    memMid.userData = { heroBin: 1087842, heroName: "9/11 Memorial Pools" };
    memMid.updateMatrixWorld(true);
    const invMem = memMid.matrixWorld.clone().invert();

    const poolGranite = createWeatheredStoneMaterial({ color: 0x3b4048, roughness: 0.78, metalness: 0.06, weathering: 0.45, seed: 2.4 });
    const poolWater = new THREE.MeshStandardMaterial({
      color: 0x246b94,
      emissive: new THREE.Color(0x3a8ec4),
      emissiveIntensity: 0.08,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: poolWater, dayBase: 0.08, baseIntensity: 0.95 });

    const oakCanopyMat = new THREE.MeshStandardMaterial({ color: 0x568b4e, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.45 });

    // Light stone memorial plaza border + both pools at exact real WGS84 coordinates
    for (const [lat, lon] of [
      [40.71208, -74.01318], // North Pool
      [40.71096, -74.01328], // South Pool
    ]) {
      const wp = latLonToLocal(lat, lon);
      const wy = sampleSidewalk(wp.x, wp.z);
      const lp = new THREE.Vector3(wp.x, wy, wp.z).applyMatrix4(invMem);
      const pool = new THREE.Group();
      pool.position.copy(lp);
      memMid.add(pool);

      addFoundationApron(pool, 60.0, 60.0, 0, 0);
      // Outer bronze-edged dark granite parapet (60m x 60m exact Twin Towers footprint!)
      addParapetRim(pool, 60, 60, 0.0, 1.5, 3.6, poolGranite);
      // Terraced cascading water ledges stepping cleanly inward down to reflecting basin
      addParapetRim(pool, 53.2, 53.2, 0.15, 1.15, 2.2, poolWater);
      addBox(pool, 52.8, 0.35, 52.8, 0.82, poolWater);
      // Crisp inner stepped waterfall drop lip + recessed central abyss void (18m x 18m)
      addParapetRim(pool, 20.6, 20.6, 0.95, 0.45, 1.2, poolWater);
      addBox(pool, 18.2, 0.38, 18.2, 0.92, poolGranite);

      // Manicured Memorial Plaza Swamp White Oak trees framing East & West avenues around each pool
      for (const sideX of [-37.5, -45.5, 37.5, 45.5]) {
        for (const tz of [-24, -8, 8, 24]) {
          // Clean dark trunk + sculpted multi-lobe oak crown
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 3.2, 6), poolGranite);
          trunk.position.set(sideX, 1.6, tz);
          pool.add(trunk);
          const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 1), oakCanopyMat);
          crown.scale.set(1.05, 0.88, 1.05);
          crown.position.set(sideX, 5.2, tz);
          crown.castShadow = true;
          pool.add(crown);
        }
      }
    }
  }

  // =========================================================================
  // 3. CHRYSLER BUILDING (405 Lexington Ave — Exact 318.9m Art Deco Sunburst!)
  // =========================================================================
  {
    const chrys = placeAt(40.751621, -73.975502, GRID_ROT);
    chrys.name = "Chrysler_Building";
    chrys.userData = { heroBin: 1036156, heroName: "Chrysler Building" };

    // Mirror-gleaming Nirosta stainless-steel sunburst crown, eagle gargoyles & spire under live sky IBL
    const steelCrown = createPatinaMetalMaterial({ color: 0xeef3f8, roughness: 0.19, metalness: 0.85, patina: 0.0, envMapIntensity: 1.40, seed: 3.1 });
    const brickDeco = createWeatheredStoneMaterial({
      color: 0xf4ede0,
      map: decoTex,
      emissive: 0xffda8c,
      emissiveMap: decoEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.58,
      metricTile: [20, 42],
      roofMat: steelCrown,
      nightEmissives,
      baseIntensity: 1.1,
      seed: 3.2,
    });

    const sunburstGlow = createImperfectGlassMaterial({
      color: 0x3b4d60,
      emissive: 0xffe39e,
      roughness: 0.09,
      metalness: 0.56,
      envMapIntensity: 1.58,
      paneW: 1.6,
      paneH: 2.4,
      rollerWave: 0.75,
      iridescence: 0.30,
      nightEmissives,
      baseIntensity: 2.5,
      seed: 3.3,
    });

    // Brighter warm cream masonry base & crisp stepped setbacks (0 -> 248m)
    addBox(chrys, 62, 54, 58, -2, brickDeco);
    addParapetRim(chrys, 62.4, 58.4, 51.8, 1.5, 1.4, steelCrown);
    addBox(chrys, 48, 56, 46, 52, brickDeco);
    addParapetRim(chrys, 48.4, 46.4, 107.8, 1.5, 1.2, steelCrown);
    addBox(chrys, 36, 76, 36, 108, brickDeco);
    addBox(chrys, 28, 66, 28, 184, brickDeco);

    // 31st-floor radiator-cap corner ornaments (108m) & 61st-floor steel eagle gargoyles (184m)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const capWing = new THREE.Mesh(new THREE.ConeGeometry(1.6, 5.2, 4), steelCrown);
        capWing.position.set(sx * 21, 108.5, sz * 20);
        capWing.rotation.z = -sx * 1.15;
        capWing.rotation.x = sz * 1.15;
        chrys.add(capWing);

        // Sculpted eagle gargoyle (swept aerodynamic wing + head beak)
        const gargBody = new THREE.Mesh(new THREE.ConeGeometry(2.3, 8.4, 4), steelCrown);
        gargBody.position.set(sx * 16.8, 184.5, sz * 16.8);
        gargBody.rotation.z = -sx * 1.12;
        gargBody.rotation.x = sz * 1.12;
        chrys.add(gargBody);

        const gargBeak = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.4, 4), steelCrown);
        gargBeak.position.set(sx * 20.6, 185.8, sz * 20.6);
        gargBeak.rotation.z = -sx * 1.3;
        gargBeak.rotation.x = sz * 1.3;
        chrys.add(gargBeak);
      }
    }

    // Finer 7-tiered stainless-steel sunburst crown arches (248m -> 284m)
    for (let t = 0; t < 7; t++) {
      const frac = t / 6;
      const y = 248.5 + t * 5.15;
      const w = 26.8 * (1 - frac * 0.72);
      const h = 6.6 * (1 - frac * 0.34);

      // Cruciform vaulted tier + scalloped arch molding ring
      const archCore = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.48, w * 0.54, h, 16), steelCrown);
      archCore.position.y = y + h * 0.5;
      archCore.rotation.y = Math.PI * 0.125;
      chrys.add(archCore);

      const archLip = new THREE.Mesh(new THREE.TorusGeometry(w * 0.51, 0.45 - frac * 0.18, 6, 20), steelCrown);
      archLip.rotation.x = Math.PI * 0.5;
      archLip.position.y = y + h * 0.92;
      chrys.add(archLip);

      // Crisp triangular Art Deco sunburst windows radiating cleanly on all 4 facades!
      const triCount = Math.max(3, 7 - t);
      for (let side = 0; side < 4; side++) {
        const angBase = side * Math.PI * 0.5;
        for (let k = 0; k < triCount; k++) {
          const u = (k + 0.5) / triCount - 0.5;
          const offset = u * w * 0.74;
          const archRise = Math.cos(u * Math.PI) * (h * 0.22);
          const tri = new THREE.Mesh(new THREE.ConeGeometry(1.05 - frac * 0.38, 2.9 - frac * 0.85, 3), sunburstGlow);
          const dist = w * 0.495;
          const lx = Math.cos(angBase) * dist - Math.sin(angBase) * offset;
          const lz = Math.sin(angBase) * dist + Math.cos(angBase) * offset;
          tri.position.set(lx, y + h * 0.48 + archRise, lz);
          tri.rotation.y = -angBase;
          tri.rotation.z = -u * 0.35;
          chrys.add(tri);
        }
      }
    }

    // Iconic Vertex Stainless-Steel Needle Spire (284m -> 318.9m EXACT!)
    const needle = new THREE.Mesh(new THREE.ConeGeometry(2.5, 35.9, 10), steelCrown);
    needle.position.y = 283 + 17.95;
    chrys.add(needle);

    // Dark-granite foundation apron (-2.40m..+0.05m)
    addFoundationApron(chrys, 62, 58, 0, 0);

    // Lexington Avenue Iconic 3-Story Triangular Stepped Dark-Granite & Chrome Art Deco Portal Arch!
    const lexPortal = addGrandRevolvingPortal(chrys, -31.0, 0, -Math.PI * 0.5, 16.0, 12.6, {
      frameMat: steelCrown,
      surroundMat: steelCrown,
      surroundTint: 0x22262c,
      accentMat: steelCrown,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.15,
    });
    // Sculpted 3-story telescoping triangular stepped Shastone black-granite & Nirosta chrome arch!
    const archTiers = [
      [15.4, 3.2, 12.2, 1.85],
      [11.8, 2.8, 14.0, 1.65],
      [8.2, 2.4, 15.6, 1.48],
      [4.6, 2.0, 17.0, 1.32],
    ];
    for (const [tw, th, ty, td] of archTiers) {
      addTintedBox(lexPortal, tw, th, td, ty, steelCrown, 0, td * 0.5, 0x22262c, true);
      addTintedBox(lexPortal, tw + 0.24, 0.24, 0.22, ty + th - 0.14, steelCrown, 0, td + 0.04, null, false);
    }
    // Iconic diagonal chrome chevron ribs framing the stepped triangular portal apex + warm sunburst wedge!
    addRibStrut(lexPortal, new THREE.Vector3(-7.6, 4.8, 1.92), new THREE.Vector3(0, 18.8, 1.52), 0.34, 0.28, steelCrown, false);
    addRibStrut(lexPortal, new THREE.Vector3(7.6, 4.8, 1.92), new THREE.Vector3(0, 18.8, 1.52), 0.34, 0.28, steelCrown, false);
    addRibStrut(lexPortal, new THREE.Vector3(-5.2, 4.8, 1.76), new THREE.Vector3(0, 15.8, 1.44), 0.24, 0.24, steelCrown, false);
    addRibStrut(lexPortal, new THREE.Vector3(5.2, 4.8, 1.76), new THREE.Vector3(0, 15.8, 1.44), 0.24, 0.24, steelCrown, false);
    addTintedBox(lexPortal, 3.4, 3.8, 0.14, 12.6, sharedWarmLobbyMat, 0, 1.42, null, false);

    // 42nd Street South Grand Art Deco Portal
    addGrandRevolvingPortal(chrys, 0, 29.0, 0, 12.2, 9.8, {
      frameMat: steelCrown,
      surroundMat: steelCrown,
      surroundTint: 0x22262c,
      accentMat: steelCrown,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 4. FLATIRON BUILDING (175 5th Ave — Exact 86.9m, Rusticated Base + Cornice!)
  // =========================================================================
  {
    const flat = placeAt(40.74106, -73.98969, GRID_ROT);
    flat.name = "Flatiron_Building";
    flat.userData = { heroBin: 1016232, heroName: "Flatiron Building" };

    const corniceMat = createWeatheredStoneMaterial({ color: 0xddd1bc, roughness: 0.80, metalness: 0.04, weathering: 0.65, seed: 4.1 });
    const terraMat = createWeatheredStoneMaterial({
      color: 0xf0e4ce,
      map: decoTex,
      emissive: 0xffd78c,
      emissiveMap: decoEm,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.68,
      metricTile: [16, 36],
      roofMat: corniceMat,
      nightEmissives,
      baseIntensity: 1.0,
      seed: 4.2,
    });

    // Exact 25° wedge shape pointing NNE (-Z in local Manhattan grid; rotateX(-PI/2) maps shape +Y -> local -Z!)
    const shape = new THREE.Shape();
    shape.moveTo(-13.2, -27.0);
    shape.lineTo(13.2, -27.0);
    shape.lineTo(2.1, 28.0);
    shape.quadraticCurveTo(0, 30.5, -2.1, 28.0);
    shape.closePath();

    // Main terracotta shaft (0 -> 85.2m)
    const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth: 87.2, bevelEnabled: false });
    bodyGeo.rotateX(-Math.PI * 0.5);
    const bodyMesh = new THREE.Mesh(bodyGeo, terraMat);
    bodyMesh.position.y = -2.0;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    flat.add(bodyMesh);

    // Sculpted rusticated limestone base arcade plinth (0 -> 14.2m)
    const baseGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 14.6,
      bevelEnabled: true,
      bevelThickness: 0.45,
      bevelSize: 0.75,
      bevelSegments: 2,
    });
    baseGeo.rotateX(-Math.PI * 0.5);
    const baseMesh = new THREE.Mesh(baseGeo, corniceMat);
    baseMesh.position.y = -1.2;
    baseMesh.castShadow = true;
    flat.add(baseMesh);

    // Sculpted arcade pilasters along the triangular base flanks & rounded prow
    const pierPts = [
      [-13.4, 24], [-11.5, 13], [-9.4, 2], [-7.4, -9], [-5.2, -20],
      [0, -30.6],
      [13.4, 24], [11.5, 13], [9.4, 2], [7.4, -9], [5.2, -20],
      [-7, 27.4], [0, 27.4], [7, 27.4],
    ];
    for (const [px, pz] of pierPts) {
      addBox(flat, 1.35, 13.8, 1.35, 0, corniceMat, px, pz);
    }

    // Projecting Beaux-Arts horizontal floor stringcourses (14m, 26m, 54m, 74m, 81.5m)
    for (const sy of [13.8, 25.5, 53.5, 73.5, 81.2]) {
      const bandGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.9,
        bevelEnabled: true,
        bevelThickness: 0.25,
        bevelSize: sy === 73.5 || sy === 81.2 ? 0.65 : 0.45,
        bevelSegments: 1,
      });
      bandGeo.rotateX(-Math.PI * 0.5);
      const band = new THREE.Mesh(bandGeo, corniceMat);
      band.position.y = sy;
      flat.add(band);
    }

    // Bold overhanging Beaux-Arts roof cornice at 84.3m -> 86.9m!
    const corniceGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 2.3,
      bevelEnabled: true,
      bevelThickness: 0.55,
      bevelSize: 1.55,
      bevelSegments: 2,
    });
    corniceGeo.rotateX(-Math.PI * 0.5);
    const cornice = new THREE.Mesh(corniceGeo, corniceMat);
    cornice.position.y = 84.3;
    cornice.castShadow = true;
    flat.add(cornice);

    // Dark-granite triangular foundation apron (-2.40m..+0.05m) hugging the exact 25° wedge!
    addFoundationShapeApron(flat, shape, 0.92, 0, 0);

    // Iconic 23rd St Prow & Broadway/5th Ave Ground-Floor Rusticated Limestone Arcade Arches!
    const flatArchRimGeo = makeSemicircularArchGeo(2.45, 1.85, 0.85);
    const flatArchGlowGeo = makeSemicircularArchGeo(1.88, 0, 0.14);
    const flatArchGlassGeo = makeSemicircularArchGeo(1.88, 0, 0.05);
    function addFlatironArcadeBay(ax, az, rotY) {
      const bay = new THREE.Group();
      bay.position.set(ax, 0, az);
      bay.rotation.y = rotY;
      flat.add(bay);
      addTintedBox(bay, 3.76, 4.6, 0.14, 0.35, sharedWarmLobbyMat, 0, 0.22, null, false);
      addTintedBox(bay, 3.76, 4.6, 0.05, 0.35, sharedPortalGlassMat, 0, 0.34, null, false);
      addTintedBox(bay, 0.12, 4.6, 0.18, 0.35, corniceMat, 0, 0.38, 0x463829, false);
      addTintedBox(bay, 3.85, 0.22, 0.24, 4.92, corniceMat, 0, 0.42, 0x463829, false);
      const aGlow = new THREE.Mesh(flatArchGlowGeo, sharedWarmLobbyMat);
      aGlow.position.set(0, 4.95, 0.22);
      bay.add(aGlow);
      const aGlass = new THREE.Mesh(flatArchGlassGeo, sharedPortalGlassMat);
      aGlass.position.set(0, 4.95, 0.34);
      bay.add(aGlass);
      const aRim = new THREE.Mesh(flatArchRimGeo, corniceMat);
      aRim.position.set(0, 4.95, 0.45);
      aRim.castShadow = true;
      bay.add(aRim);
    }

    // Acute 23rd St Prow showcase arcade arch + flanking Broadway (-X) & 5th Ave (+X) ground arcade bays!
    addFlatironArcadeBay(0, -30.9, Math.PI);
    const eastFlankRot = Math.atan2(55.0, -11.1);  // +1.770 rad (outward ENE normal)
    const westFlankRot = Math.atan2(-55.0, -11.1); // -1.770 rad (outward WNW normal)
    for (const zBay of [-17.5, -10.0, 10.5, 18.5]) {
      const t = (27.0 - zBay) / 55.0;
      const xEdge = 13.2 - 11.1 * t + 0.72;
      addFlatironArcadeBay(xEdge, zBay, eastFlankRot);
      addFlatironArcadeBay(-xEdge, zBay, westFlankRot);
    }

    // Carved Grand Beaux-Arts Entrance Portals on East (5th Ave), West (Broadway) & South (22nd St) Facades!
    for (const [ex, ez, erot] of [
      [8.55, 0.0, eastFlankRot],
      [-8.55, 0.0, westFlankRot],
      [0.0, 27.7, 0],
    ]) {
      const fp = addGrandRevolvingPortal(flat, ex, ez, erot, 8.8, 7.8, {
        frameMat: corniceMat,
        frameTint: 0x463829,
        surroundMat: corniceMat,
        accentMat: corniceMat,
        accentTint: 0x9c7b44,
        style: "deco",
        revolvingCount: 2,
        canopyDepth: 2.4,
        canopyY: 3.7,
      });
      // Sculpted Beaux-Arts semicircular limestone archivolt crowning each Flatiron entrance!
      const entArch = new THREE.Mesh(makeSemicircularArchGeo(3.6, 2.8, 1.6), corniceMat);
      entArch.position.set(0, 7.5, 0.9);
      entArch.castShadow = true;
      fp.add(entArch);
    }
  }

  // =========================================================================
  // 5. STATUE OF LIBERTY (Liberty Island — Facing SE 38°, Exact 93.0m Total!)
  // =========================================================================
  {
    const lib = placeAt(40.689249, -74.044500, (38 * Math.PI) / 180, 1.5);
    lib.name = "Statue_of_Liberty";
    lib.userData = { heroBin: 1000000, heroName: "Statue of Liberty" };

    const graniteMat = createWeatheredStoneMaterial({ color: 0xc8c0b2, roughness: 0.82, metalness: 0.04, weathering: 0.72, seed: 5.1 });
    const patinaMat = createPatinaMetalMaterial({ color: 0x6cb8a4, roughness: 0.42, metalness: 0.36, patina: 0.82, patinaColor: 0x56a892, envMapIntensity: 0.94, seed: 5.2 });
    const goldFlameMat = createPatinaMetalMaterial({
      color: 0xffd65c,
      emissive: 0xffae26,
      roughness: 0.18,
      metalness: 0.85,
      patina: 0.0,
      envMapIntensity: 1.40,
      nightEmissives,
      dayBase: 0.55,
      baseIntensity: 3.6,
      pulse: 3.1,
      seed: 5.3,
    });

    // Stone Waterfront Plaza surrounding the Fort Wood star bastion
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(48.5, 51.0, 4.2, 22), graniteMat);
    plaza.position.y = -0.5;
    plaza.receiveShadow = true;
    lib.add(plaza);

    // Fort Wood 11-pointed star granite bastion (0 -> 15.5m) + upper star parapet rim
    const starShape = new THREE.Shape();
    const pts = 11;
    for (let i = 0; i < pts * 2; i++) {
      const a = (i / (pts * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? 38.0 : 28.0;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();
    const fortGeo = new THREE.ExtrudeGeometry(starShape, { depth: 16.5, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.6, bevelSegments: 1 });
    fortGeo.rotateX(-Math.PI * 0.5);
    const fortMesh = new THREE.Mesh(fortGeo, graniteMat);
    fortMesh.position.y = -1.8;
    fortMesh.castShadow = true;
    fortMesh.receiveShadow = true;
    lib.add(fortMesh);

    // Grand Neo-Classical Granite Pedestal with Colonnade Arches & Moldings (14.8m -> 46.9m)
    addBox(lib, 25.4, 5.8, 25.4, 14.8, graniteMat);
    addBox(lib, 26.8, 1.3, 26.8, 19.6, graniteMat); // Lower cornice molding
    addBox(lib, 19.6, 17.5, 19.6, 20.8, graniteMat); // Main pedestal shaft
    // Classical corner pilasters & colonnade gallery piers around pedestal top (33.5m -> 39.5m)
    for (const sx of [-9.6, 9.6]) {
      for (const sz of [-9.6, 9.6]) {
        addBox(lib, 2.2, 18.0, 2.2, 20.8, graniteMat, sx, sz);
      }
    }
    for (const p of [-6.4, -3.2, 0, 3.2, 6.4]) {
      addBox(lib, 1.15, 5.4, 1.4, 34.2, graniteMat, p, 9.8);
      addBox(lib, 1.15, 5.4, 1.4, 34.2, graniteMat, p, -9.8);
      addBox(lib, 1.4, 5.4, 1.15, 34.2, graniteMat, 9.8, p);
      addBox(lib, 1.4, 5.4, 1.15, 34.2, graniteMat, -9.8, p);
    }
    // Upper pediment cornice + Observation Balcony & Balustrade (39.5m -> 46.9m)
    addBox(lib, 21.6, 2.0, 21.6, 39.4, graniteMat);
    addBox(lib, 17.2, 3.8, 17.2, 41.2, graniteMat);
    addBox(lib, 19.2, 2.1, 19.2, 44.8, graniteMat);

    // Sculpted Copper Patina Statue of Liberty (46.9m -> 93.0m EXACT, facing SE +Z!)
    // Anatomically facing +Z viewer: Right torch arm is at -X (viewer left), Left tablet arm is at +X (viewer right)
    const robeBase = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 7.8, 25.8, 18), patinaMat);
    robeBase.position.y = 46.9 + 12.9;
    robeBase.castShadow = true;
    lib.add(robeBase);
    // Draped sculptural toga folds & sash sweeping from left shoulder (+X) down to right hip (-X)
    const sash = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.4, 11.0, 14), patinaMat);
    sash.position.set(0.6, 70.5, 0.5);
    sash.rotation.z = -0.22;
    lib.add(sash);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.1, 8.2, 14), patinaMat);
    torso.position.y = 75.6;
    lib.add(torso);
    // Sculpted Head facing +Z with classical brow/nose profile & rear hair chignon bun
    const head = new THREE.Mesh(new THREE.SphereGeometry(2.65, 16, 14), patinaMat);
    head.scale.set(0.92, 1.16, 0.98);
    head.position.set(0, 82.0, 0.3);
    lib.add(head);
    const noseRidge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.45, 0.95), patinaMat);
    noseRidge.position.set(0, 81.9, 2.55);
    lib.add(noseRidge);
    const hairBun = new THREE.Mesh(new THREE.SphereGeometry(1.35, 10, 10), patinaMat);
    hairBun.position.set(0, 81.6, -1.95);
    lib.add(hairBun);
    // Circular Diadem Band + Iconic 7-Ray Sculpted Crown facing +Z!
    const diadem = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.34, 8, 18), patinaMat);
    diadem.rotation.x = Math.PI * 0.42;
    diadem.position.set(0, 83.2, 0.5);
    lib.add(diadem);
    for (let i = 0; i < 7; i++) {
      const ang = ((i - 3) / 3) * 1.18;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.36, 4.1, 5), patinaMat);
      spike.position.set(Math.sin(ang) * 3.4, 83.6 + Math.cos(ang) * 1.6, 0.75);
      spike.rotation.z = -ang;
      lib.add(spike);
    }
    // Left arm (+X = viewer right) cradling Tabula Ansata Tablet ("JULY IV MDCCLXXVI")
    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 7.6, 10), patinaMat);
    leftArm.position.set(4.0, 74.2, 1.0);
    leftArm.rotation.z = -0.28;
    lib.add(leftArm);
    const tablet = new THREE.Mesh(new THREE.BoxGeometry(2.7, 6.2, 1.1), patinaMat);
    tablet.position.set(4.5, 74.2, 2.0);
    tablet.rotation.z = -0.24;
    tablet.rotation.y = -0.18;
    lib.add(tablet);

    // Raised Right Arm (-X = viewer left), Torch Gallery & Radiant Golden Flame reaching 93.0m!
    const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, 13.0, 12), patinaMat);
    rightArm.position.set(-4.1, 83.1, 0.8);
    rightArm.rotation.z = 0.14;
    lib.add(rightArm);
    const torchGallery = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.2, 2.4, 14), patinaMat);
    torchGallery.position.set(-4.95, 89.6, 0.8);
    lib.add(torchGallery);
    const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(1.42, 4.0, 12), goldFlameMat);
    flameOuter.position.set(-4.95, 91.0, 0.8);
    lib.add(flameOuter);
  }

  // =========================================================================
  // 6. OCULUS — WTC TRANSPORTATION HUB (Crisp Architectural White Ribcage!)
  // =========================================================================
  {
    const oculus = placeAt(40.71158, -74.01142, WTC_ROT);
    oculus.name = "WTC_Oculus";
    oculus.userData = { heroBin: 0, heroName: "World Trade Center Oculus" };

    // Clean bright Apple Maps daylight white steel ribs with crisp satin IBL sheen
    const whiteSteel = createPatinaMetalMaterial({
      color: 0xf6f8fb,
      emissive: 0xc4ddf8,
      roughness: 0.28,
      metalness: 0.26,
      patina: 0.0,
      envMapIntensity: 0.98,
      nightEmissives,
      baseIntensity: 0.45,
      seed: 6.1,
    });

    const skylightMat = createImperfectGlassMaterial({
      color: 0xcbe2f5,
      emissive: 0xfff4d8,
      roughness: 0.08,
      metalness: 0.56,
      envMapIntensity: 1.65,
      paneW: 2.2,
      paneH: 3.0,
      rollerWave: 0.92,
      iridescence: 0.38,
      nightEmissives,
      baseIntensity: 1.45,
      seed: 6.2,
    });

    // Clean marble ground plinth & central elliptical glass hull (106m long x 36m wide)
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.4, 28), whiteSteel);
    plinth.scale.set(54, 1, 21);
    plinth.position.y = 0.2;
    oculus.add(plinth);

    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), skylightMat);
    hull.scale.set(52, 23.5, 18.2);
    hull.position.y = 4.2;
    oculus.add(hull);

    // 35 sculptural outward-sweeping white steel wing ribs
    for (let i = -17; i <= 17; i++) {
      const t = i / 17;
      const x = t * 50.5;
      const env = Math.sqrt(Math.max(0.04, 1 - t * t));
      const ribH = 14 + env * 35;
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.92, ribH, 1.85), whiteSteel);
        rib.position.set(x, ribH * 0.42 + 0.5, side * (11.8 + env * 13.5));
        rib.rotation.x = side * (0.42 + (1 - env) * 0.18);
        rib.castShadow = true;
        oculus.add(rib);
      }
    }

    // Dark-granite elliptical foundation apron (-2.40m..+0.05m) + East & West Transit Hub Glass Portals
    addFoundationCylApron(oculus, 54.0, 21.0, 28, 0, 0);
    addGrandRevolvingPortal(oculus, -52.5, 0, -Math.PI * 0.5, 11.6, 7.4, {
      frameMat: whiteSteel,
      surroundMat: whiteSteel,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.75,
    });
    addGrandRevolvingPortal(oculus, 52.5, 0, Math.PI * 0.5, 11.6, 7.4, {
      frameMat: whiteSteel,
      surroundMat: whiteSteel,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.75,
    });
  }

  // =========================================================================
  // 7. VESSEL — HUDSON YARDS (46m Luminous Rose-Copper Honeycomb Spiral!)
  // =========================================================================
  {
    const vessel = placeAt(40.75382, -74.00215, 0);
    vessel.name = "Hudson_Yards_Vessel";
    vessel.userData = { heroBin: 0, heroName: "Hudson Yards Vessel" };

    // Mirror-polished rose-copper honeycomb lattice gleaming with live PMREM sky & sunset reflections!
    const copperMat = createPatinaMetalMaterial({
      color: 0xe29a66,
      emissive: 0xff9d4a,
      roughness: 0.20,
      metalness: 0.84,
      patina: 0.06,
      patinaColor: 0x9c6244,
      envMapIntensity: 1.42,
      nightEmissives,
      baseIntensity: 0.72,
      seed: 7.1,
    });

    // Clean circular brushed-bronze courtyard plinth base (keeps Vessel ultra-lean at 1 DC!)
    const baseDisk = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 12.2, 2.0, 24), copperMat);
    baseDisk.position.y = 0.6;
    vessel.add(baseDisk);

    // 11 expanding honeycomb spiral tiers (15m base -> 46m rim, 46m tall)
    const rings = 11;
    for (let r = 0; r < rings; r++) {
      const f = r / (rings - 1);
      const y = 2.0 + f * 44.0;
      const rad = 7.5 + f * 15.5;
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.78, 6, 24), copperMat);
      ringMesh.rotation.x = Math.PI * 0.5;
      ringMesh.position.y = y;
      vessel.add(ringMesh);

      if (r < rings - 1) {
        const fNext = (r + 1) / (rings - 1);
        const yNext = 2.0 + fNext * 44.0;
        const radNext = 7.5 + fNext * 15.5;
        const segs = 16;
        for (let s = 0; s < segs; s++) {
          const a0 = ((s + (r % 2) * 0.5) / segs) * Math.PI * 2;
          const a1 = a0 + Math.PI / segs;
          const a2 = a0 - Math.PI / segs;
          for (const targetA of [a1, a2]) {
            const p0 = new THREE.Vector3(Math.cos(a0) * rad, y, Math.sin(a0) * rad);
            const p1 = new THREE.Vector3(Math.cos(targetA) * radNext, yNext, Math.sin(targetA) * radNext);
            const dir = new THREE.Vector3().subVectors(p1, p0);
            const strut = new THREE.Mesh(new THREE.BoxGeometry(0.88, dir.length(), 1.25), copperMat);
            strut.position.copy(p0).addScaledVector(dir, 0.5);
            strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
            vessel.add(strut);
          }
        }
      }
    }

    // Dark-granite circular foundation apron (-2.40m..+0.05m) + courtyard entrance threshold portals
    addFoundationCylApron(vessel, 12.2, 12.2, 24, 0, 0);
    for (const side of [-1, 1]) {
      addTintedBox(vessel, 5.4, 0.35, 2.2, 0.0, sharedPortalStoneMat, 0, side * 12.2, 0x42474e, false);
      addTintedBox(vessel, 4.2, 3.2, 0.18, 0.35, sharedWarmLobbyMat, 0, side * 11.4, null, false);
      addTintedBox(vessel, 0.55, 3.5, 0.9, 0.35, copperMat, -2.2, side * 11.6, null, true);
      addTintedBox(vessel, 0.55, 3.5, 0.9, 0.35, copperMat, 2.2, side * 11.6, null, true);
      addTintedBox(vessel, 5.1, 0.45, 1.1, 3.65, copperMat, 0, side * 11.6, null, true);
    }
  }

  // =========================================================================
  // 8. 432 PARK AVENUE (425.7m Ultra-Slender Architectural White Concrete Grid!)
  // =========================================================================
  {
    const p432 = placeAt(40.76160, -73.97183, GRID_ROT);
    p432.name = "432_Park_Avenue";
    p432.userData = { heroBin: 1089427, heroName: "432 Park Avenue" };

    const whiteGridTex = makeFacadeTexture({
      bg: "#f2efe8",
      win: "#354c63",
      winDeep: "#223447",
      mullion: "#eae6dc",
      sill: "#ffffff",
      cols: 6,
      rows: 12,
      winW: 0.62,
      winH: 0.62,
      horizontalBands: true,
      seedOffset: 4,
    });
    const whiteGridEm = makeFacadeTexture({
      lit: "#fff0cc",
      cols: 6,
      rows: 12,
      winW: 0.62,
      winH: 0.62,
      isEmissive: true,
      seedOffset: 4,
    });

    const whiteGridPbr = makeFacadePbrMap({
      cols: 6,
      rows: 12,
      winW: 0.62,
      winH: 0.62,
      matRough: 0.82,
      matMetal: 0.04,
      winRough: 0.12,
      winMetal: 0.56,
    });

    const crownGlow = createWeatheredStoneMaterial({
      color: 0xf4f2ec,
      emissive: 0xfff5dc,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.34,
      nightEmissives,
      baseIntensity: 1.65,
      seed: 8.1,
    });

    const concreteMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: whiteGridTex,
      roughnessMap: whiteGridPbr,
      metalnessMap: whiteGridPbr,
      emissive: 0xffeec4,
      emissiveMap: whiteGridEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.62,
      paneW: 28.5 / 6,
      paneH: 57.0 / 12,
      rollerWave: 1.05,
      iridescence: 0.34,
      metricTile: [28.5, 57.0],
      roofMat: crownGlow,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 8.2,
    });

    // Clean architectural medium-slate mechanical core (never pitch-black!)
    const windFloorMat = createPatinaMetalMaterial({ color: 0x4b5563, roughness: 0.62, metalness: 0.28, patina: 0.0, envMapIntensity: 0.75, seed: 8.3 });

    const segs = [
      [0, 68], [76, 134], [142, 200], [208, 266], [274, 332], [340, 405],
    ];
    for (const [b, t] of segs) {
      addBox(p432, 28.5, t - b, 28.5, b === 0 ? -2 : b, concreteMat);
    }
    // 5 double-height open-air mechanical wind floors framed by illuminated white piers
    for (const yM of [68, 134, 200, 266, 332]) {
      addBox(p432, 22.8, 8.0, 22.8, yM, windFloorMat);
      for (const sx of [-13, -4.5, 4.5, 13]) {
        for (const sz of [-13, 13]) {
          addBox(p432, sx === -13 || sx === 13 ? 2.5 : 1.4, 8.2, 2.5, yM, crownGlow, sx, sz);
        }
      }
      for (const sz of [-4.5, 4.5]) {
        for (const sx of [-13, 13]) {
          addBox(p432, 2.5, 8.2, 1.4, yM, crownGlow, sx, sz);
        }
      }
    }
    // Illuminated architectural white parapet crown reaching EXACT 425.7m!
    addBox(p432, 28.5, 20.7, 28.5, 405, crownGlow);

    // Dark-granite foundation apron (-2.40m..+0.05m) + 56th St & 57th St Modernist Lobby Portals
    addFoundationApron(p432, 28.5, 28.5, 0, 0);
    addGrandRevolvingPortal(p432, 0, 14.25, 0, 11.4, 8.6, {
      frameMat: windFloorMat,
      surroundMat: crownGlow,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
    addGrandRevolvingPortal(p432, 0, -14.25, Math.PI, 11.4, 8.6, {
      frameMat: windFloorMat,
      surroundMat: crownGlow,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 9. CITIGROUP CENTER / 601 LEXINGTON AVE (278.9m Iconic 45° Beveled Roof!)
  // =========================================================================
  {
    // Exact BIN 1036474 block (53rd–54th St & Lexington Ave), cleanly grounded at sampleTerrain + 0.44m
    const citi = placeAt(40.75852, -73.97028, GRID_ROT);
    citi.name = "Citigroup_Center";
    citi.userData = { heroBin: 1036474, heroName: "Citigroup Center" };

    const alumTex = makeFacadeTexture({
      bg: "#e6edf4",
      win: "#3f5b74",
      winDeep: "#294054",
      mullion: "#f2f6fa",
      sill: "#f6f9fc",
      cols: 10,
      rows: 18,
      winW: 0.78,
      winH: 0.46,
      horizontalBands: true,
      seedOffset: 5,
    });
    const alumEm = makeFacadeTexture({
      lit: "#e6f2ff",
      cols: 10,
      rows: 18,
      winW: 0.78,
      winH: 0.46,
      isEmissive: true,
      seedOffset: 5,
    });

    const alumPbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.78,
      winH: 0.46,
      matRough: 0.24,
      matMetal: 0.82,
      winRough: 0.12,
      winMetal: 0.56,
    });

    // Gleaming anodized silver aluminum mega-stilts & 45-degree roof cladding under live PMREM sky IBL
    const stiltMat = createPatinaMetalMaterial({ color: 0xe6edf5, roughness: 0.24, metalness: 0.82, patina: 0.0, envMapIntensity: 1.38, seed: 9.1 });
    const alumMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: alumTex,
      roughnessMap: alumPbr,
      metalnessMap: alumPbr,
      emissive: 0xe6f2ff,
      emissiveMap: alumEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.56,
      paneW: 24 / 10,
      paneH: 54 / 18,
      rollerWave: 1.0,
      iridescence: 0.34,
      metricTile: [24, 54],
      roofMat: stiltMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 9.2,
    });

    // Iconic 4 mega-stilts centered on each facade lifting the tower 35m off the street
    addBox(citi, 11, 38, 11, -2, stiltMat, 0, 19);
    addBox(citi, 11, 38, 11, -2, stiltMat, 0, -19);
    addBox(citi, 11, 38, 11, -2, stiltMat, 19, 0);
    addBox(citi, 11, 38, 11, -2, stiltMat, -19, 0);
    addBox(citi, 18, 38, 18, -2, stiltMat, 0, 0);

    // Main 48m x 48m bright silver-white shaft (35m -> 231m)
    addBox(citi, 48, 196, 48, 35, alumMat);

    // Iconic 45° sloped roof prism (231m -> 278.9m EXACT!) + crisp ridge trim
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-24, 0);
    wedgeShape.lineTo(24, 0);
    wedgeShape.lineTo(-24, 47.9);
    wedgeShape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: 48, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -24);
    const wedge = new THREE.Mesh(wedgeGeo, alumMat);
    wedge.position.y = 231;
    wedge.castShadow = true;
    citi.add(wedge);
    addBox(citi, 1.8, 1.4, 48.6, 277.6, stiltMat, -23.4, 0);

    // Dark-granite foundation aprons under all 4 mega-stilts & central core (-2.40m..+0.05m)
    addFoundationApron(citi, 11, 11, 0, 19);
    addFoundationApron(citi, 11, 11, 0, -19);
    addFoundationApron(citi, 11, 11, 19, 0);
    addFoundationApron(citi, 11, 11, -19, 0);
    addFoundationApron(citi, 18, 18, 0, 0);

    // Sleek Lexington Ave & 53rd St Atrium Lobby Portals beneath the raised mega-stilts!
    addGrandRevolvingPortal(citi, -9.0, 0, -Math.PI * 0.5, 11.8, 8.4, {
      frameMat: stiltMat,
      surroundMat: stiltMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 3.9,
    });
    addGrandRevolvingPortal(citi, 0, 9.0, 0, 11.8, 8.4, {
      frameMat: stiltMat,
      surroundMat: stiltMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 3.9,
    });
  }

  // =========================================================================
  // 10. WOOLWORTH BUILDING (233 Broadway — Exact 241.4m Neo-Gothic Spire!)
  // =========================================================================
  {
    const wool = placeAt(40.71244, -74.00831, GRID_ROT);
    wool.name = "Woolworth_Building";
    wool.userData = { heroBin: 1001417, heroName: "Woolworth Building" };

    const copperRoof = createPatinaMetalMaterial({ color: 0x64aa96, roughness: 0.40, metalness: 0.40, patina: 0.78, patinaColor: 0x52a68e, envMapIntensity: 0.96, seed: 10.1 });
    const gothMat = createWeatheredStoneMaterial({
      color: 0xf4eee2,
      map: decoTex,
      emissive: 0xffe1a0,
      emissiveMap: decoEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.65,
      metricTile: [18, 40],
      roofMat: copperRoof,
      nightEmissives,
      baseIntensity: 1.05,
      seed: 10.2,
    });

    // U-shaped 29-story ivory terracotta base (0 -> 115m) with iconic side wings
    addBox(wool, 52, 117, 26, -2, gothMat, 0, -9);
    addBox(wool, 16, 117, 22, -2, gothMat, -18, 11);
    addBox(wool, 16, 117, 22, -2, gothMat, 18, 11);
    // Slender Neo-Gothic tower shaft (115m -> 208m) + stepped setback flying buttress shoulders
    addBox(wool, 26, 93, 26, 115, gothMat, 0, -8);
    addBox(wool, 30, 32, 30, 115, gothMat, 0, -8);
    // 4 Corner Gothic Pinnacles + Pyramidal Green Copper Spire reaching EXACT 241.4m!
    for (const sx of [-11.5, 11.5]) {
      for (const sz of [-19.5, 3.5]) {
        const pinBase = new THREE.Mesh(new THREE.BoxGeometry(3.6, 12, 3.6), gothMat);
        pinBase.position.set(sx, 206, sz);
        wool.add(pinBase);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(2.5, 19, 4), gothMat);
        pin.position.set(sx, 220, sz);
        pin.rotation.y = Math.PI * 0.25;
        wool.add(pin);
      }
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(13.6, 33.4, 4), copperRoof);
    spire.position.set(0, 208 + 16.7, -8);
    spire.rotation.y = Math.PI * 0.25;
    spire.castShadow = true;
    wool.add(spire);

    // Dark-granite foundation aprons under U-shaped Neo-Gothic base (-2.40m..+0.05m)
    addFoundationApron(wool, 52, 26, 0, -9);
    addFoundationApron(wool, 16, 22, -18, 11);
    addFoundationApron(wool, 16, 22, 18, 11);

    // 233 Broadway Grand Neo-Gothic Cathedral-of-Commerce Bronze & Limestone Portal!
    const woolMain = addGrandRevolvingPortal(wool, 26.0, -9.0, Math.PI * 0.5, 13.6, 10.6, {
      frameMat: copperRoof,
      frameTint: 0x3b423a,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xefe7d6,
      accentMat: copperRoof,
      accentTint: 0x5d8c7c,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.2,
      canopyY: 4.1,
    });
    // Pointed Neo-Gothic stone archivolt crest crowning the Broadway entrance
    const woolGothArch = new THREE.Mesh(makePointedArchGeo(4.8, 5.2, 0.95, 1.5), sharedPortalStoneMat);
    woolGothArch.position.set(0, 10.4, 0.9);
    woolGothArch.userData.tintColor = 0xefe7d6;
    woolMain.add(woolGothArch);

    // Park Place North Entrance Portal
    addGrandRevolvingPortal(wool, 0, -22.0, Math.PI, 9.4, 7.8, {
      frameMat: copperRoof,
      frameTint: 0x3b423a,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xefe7d6,
      style: "deco",
      revolvingCount: 1,
      canopyDepth: 2.5,
      canopyY: 3.8,
    });
  }

  // =========================================================================
  // 11. TIMES SQUARE — ONE TIMES SQUARE (111m Bowtie Tower + NYE Ball) & TKTS!
  // =========================================================================
  {
    // Placed at exact DoITT One Times Square parcel center (BIN 1022581)
    const ots = placeAt(40.75622, -73.98656, GRID_ROT);
    ots.name = "One_Times_Square";
    ots.userData = { heroBin: 1022581, heroName: "One Times Square" };

    const tsFrameMat = createPatinaMetalMaterial({ color: 0x3b4450, roughness: 0.54, metalness: 0.34, patina: 0.0, envMapIntensity: 0.80, seed: 11.1 });
    const chromeMat = createPatinaMetalMaterial({ color: 0xe8eff6, roughness: 0.22, metalness: 0.84, patina: 0.0, envMapIntensity: 1.38, seed: 11.2 });
    const billboardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: billboardTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: billboardTex,
      emissiveIntensity: 0.38,
      roughness: 0.22,
      metalness: 0.12,
      envMapIntensity: 0.85,
    });
    nightEmissives.push({ mat: billboardMat, dayBase: 0.38, baseIntensity: 1.15 });

    const nyeBallMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: new THREE.Color(0xffd27a),
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.55,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: nyeBallMat, dayBase: 0.45, baseIntensity: 2.6, colorCycle: true });

    // Narrow trapezoidal bowtie tower core (16.8m south @ +Z -> 6.8m north prow @ -Z, 111.0m tall!)
    // Note: rotateX(-PI/2) maps shape +Y -> local -Z
    const bowShape = new THREE.Shape();
    bowShape.moveTo(-8.4, -16.5);
    bowShape.lineTo(8.4, -16.5);
    bowShape.lineTo(3.4, 16.5);
    bowShape.lineTo(-3.4, 16.5);
    bowShape.closePath();

    const coreGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 113.0, bevelEnabled: false });
    coreGeo.rotateX(-Math.PI * 0.5);
    const coreMesh = new THREE.Mesh(coreGeo, tsFrameMat);
    coreMesh.position.y = -2.0;
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    ots.add(coreMesh);

    // Rooftop crown parapet cornice at 111m
    const crownGeo = new THREE.ExtrudeGeometry(bowShape, { depth: 2.2, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.65, bevelSegments: 1 });
    crownGeo.rotateX(-Math.PI * 0.5);
    const crownMesh = new THREE.Mesh(crownGeo, chromeMat);
    crownMesh.position.y = 109.2;
    ots.add(crownMesh);

    // Helper: mount a proud 3D LED billboard cabinet onto the tower with zero z-fighting
    function addScreen(w, h, x, yBot, z, rotY, panelIdx) {
      const m = new THREE.Mesh(makeBillboardBoxGeo(w, h, 0.72, panelIdx), billboardMat);
      m.position.set(x, yBot + h * 0.5, z);
      m.rotation.y = rotY;
      m.castShadow = true;
      ots.add(m);
    }

    // Famous stacked North-facing LED waterfall facing up Times Square (-Z)!
    const northTiers = [
      [7.4, 15.0, 5.5, 5],
      [7.8, 17.5, 22.0, 0],
      [8.2, 18.0, 41.0, 1],
      [8.2, 18.5, 60.5, 2],
      [8.0, 16.5, 80.5, 3],
      [7.8, 12.0, 98.0, 7],
    ];
    for (const [w, h, yb, pIdx] of northTiers) {
      addScreen(w, h, 0, yb, -17.0, Math.PI, pIdx);
    }

    // Stacked East (Broadway) & West (7th Ave) angled flank billboards (dual portrait columns per flank!)
    // Wall runs linearly from (x=3.4, z=-16.5) to (x=8.4, z=+16.5), slope atan2(5.0, 33.0) ≈ 0.150 rad
    const flankAng = Math.atan2(5.0, 33.0);
    const flankFrontTiers = [
      [10.2, 18.0, 8.0, 6, 4],
      [10.4, 20.5, 28.0, 2, 0],
      [10.4, 20.5, 50.5, 1, 5],
      [10.2, 20.5, 73.0, 4, 3],
      [9.6, 13.5, 95.5, 7, 6],
    ];
    for (const [w, h, yb, pE, pW] of flankFrontTiers) {
      addScreen(w, h, 5.18, yb, -8.5, Math.PI * 0.5 + flankAng, pE);
      addScreen(w, h, -5.18, yb, -8.5, -Math.PI * 0.5 - flankAng, pW);
    }
    const flankRearTiers = [
      [11.0, 21.0, 22.0, 3, 1],
      [11.0, 21.5, 45.5, 5, 2],
      [11.0, 21.5, 69.5, 0, 7],
      [10.4, 15.0, 93.5, 6, 4],
    ];
    for (const [w, h, yb, pE, pW] of flankRearTiers) {
      addScreen(w, h, 7.30, yb, 5.5, Math.PI * 0.5 + flankAng, pE);
      addScreen(w, h, -7.30, yb, 5.5, -Math.PI * 0.5 - flankAng, pW);
    }
    // South-facing Broadway marquee crown signs (+Z)
    addScreen(15.2, 22.0, 0, 72.0, 17.0, 0, 5);
    addScreen(15.2, 24.0, 0, 44.0, 17.0, 0, 1);

    // Iconic Rooftop New Year's Eve Ball Drop Mast (111m -> 134m) + Waterford Crystal Ball!
    addBox(ots, 3.4, 3.2, 3.4, 111.0, chromeMat, 0, -4.5);
    const mastPole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 22.5, 10), chromeMat);
    mastPole.position.set(0, 123.0, -4.5);
    ots.add(mastPole);
    // Open steel lattice mast corner struts
    for (const sx of [-1.1, 1.1]) {
      for (const sz of [-1.1, 1.1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 19.0, 6), chromeMat);
        leg.position.set(sx, 121.0, -4.5 + sz);
        ots.add(leg);
      }
    }
    // Iconic illuminated geodesic New Year's Eve Ball poised near top of mast!
    const nyeBall = new THREE.Mesh(new THREE.IcosahedronGeometry(2.35, 1), nyeBallMat);
    nyeBall.position.set(0, 131.6, -4.5);
    ots.add(nyeBall);

    // Nearby Iconic Vibrant Red TKTS Glass Staircase Wedge at Duffy Square (40.75916, -73.98492)!
    // Batched with One_Times_Square (same BIN 1022581) so brushed chrome shares 1 draw call cleanly!
    ots.updateMatrixWorld(true);
    const invOts = ots.matrixWorld.clone().invert();
    const tktsWorld = latLonToLocal(40.75916, -73.98492);
    const tktsY = sampleSidewalk(tktsWorld.x, tktsWorld.z);
    const tkts = new THREE.Group();
    tkts.name = "Times_Square_TKTS";
    tkts.position.copy(new THREE.Vector3(tktsWorld.x, tktsY, tktsWorld.z).applyMatrix4(invOts));
    ots.add(tkts);

    // Dark-granite foundation aprons for One Times Square bowtie tower & TKTS wedge (-2.40m..+0.05m)
    addFoundationShapeApron(ots, bowShape, 0.22, 0, 0);
    addFoundationApron(tkts, 13.4, 21.8, 0, 0);

    // One Times Square North Prow & South 42nd St Illuminated Street-Level Portals
    addGrandRevolvingPortal(ots, 0, -16.5, Math.PI, 6.4, 5.1, {
      frameMat: chromeMat,
      surroundMat: tsFrameMat,
      style: "modern",
      revolvingCount: 1,
      canopyDepth: 2.0,
      canopyY: 3.55,
    });
    addGrandRevolvingPortal(ots, 0, 16.5, 0, 10.8, 6.8, {
      frameMat: chromeMat,
      surroundMat: tsFrameMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.6,
      canopyY: 3.8,
    });

    const tktsRedMat = createImperfectGlassMaterial({
      color: 0xe62638,
      emissive: 0xff2838,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.58,
      paneW: 1.8,
      paneH: 1.2,
      rollerWave: 0.65,
      iridescence: 0.26,
      nightEmissives,
      dayBase: 0.28,
      baseIntensity: 1.35,
      seed: 11.3,
    });

    // Clean wedge base housing beneath the glowing staircase (envelops 4.9m TKTS booth stub cleanly)
    const steps = 22;
    const totalLen = 21.5;
    const maxH = 8.4;
    for (let s = 0; s < steps; s++) {
      const f = (s + 0.5) / steps; // 0 = south toe (+Z), 1 = north overlook (-Z)
      const stepH = 0.65 + f * (maxH - 0.65);
      const stepW = 7.2 + f * 6.0; // tapers 7.2m (south) -> 13.2m (north)
      const zPos = totalLen * 0.5 - f * totalLen;
      addBox(tkts, stepW, stepH, totalLen / steps + 0.12, 0, tktsRedMat, 0, zPos);
    }
    // Brushed stainless-steel side trim rails & top overlook safety glass parapet
    addBox(tkts, 13.4, 1.2, 0.35, maxH, chromeMat, 0, -totalLen * 0.5 + 0.25);
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, Math.hypot(totalLen, maxH)), chromeMat);
      rail.position.set(side * 5.2, maxH * 0.5 + 0.85, 0);
      rail.rotation.x = Math.atan2(maxH, totalLen);
      rail.rotation.y = side * -0.135;
      tkts.add(rail);
    }
  }

  // =========================================================================
  // 12. GRAND CENTRAL TERMINAL (110m x 72m Beaux-Arts + Park Ave Viaduct!)
  // =========================================================================
  {
    const gct = placeAt(40.75273, -73.97722, GRID_ROT);
    gct.name = "Grand_Central_Terminal";
    gct.userData = { heroBin: 1035381, heroName: "Grand Central Terminal" };

    // 4 crisp museum-grade materials -> 4 draw calls total!
    const gctStoneMat = createWeatheredStoneMaterial({ color: 0xe8dfd0, roughness: 0.80, metalness: 0.04, weathering: 0.62, seed: 12.1 });
    const gctGlassMat = createImperfectGlassMaterial({
      color: 0x8bb4d4,
      emissive: 0xffd688,
      roughness: 0.09,
      metalness: 0.56,
      envMapIntensity: 1.60,
      paneW: 2.2,
      paneH: 3.4,
      rollerWave: 0.90,
      iridescence: 0.28,
      nightEmissives,
      baseIntensity: 1.55,
      seed: 12.2,
    });

    const gctCopperMat = createPatinaMetalMaterial({ color: 0x5ca693, roughness: 0.40, metalness: 0.38, patina: 0.80, patinaColor: 0x4ea28c, envMapIntensity: 0.96, seed: 12.3 });
    const gctGoldMat = createPatinaMetalMaterial({
      color: 0xf4d682,
      emissive: 0xffe4a0,
      roughness: 0.24,
      metalness: 0.82,
      patina: 0.0,
      envMapIntensity: 1.38,
      nightEmissives,
      dayBase: 0.12,
      baseIntensity: 1.95,
      seed: 12.4,
    });

    // Main Beaux-Arts Indiana limestone massing: exact 110m (E-W) x 72m (N-S)
    // Lower rusticated ground base (0 -> 11.5m)
    addBox(gct, 110, 13.5, 72, -2, gctStoneMat);
    // Main Concourse inner wall body (recessed slightly behind the grand colonnade)
    addBox(gct, 106, 20.5, 68, 11.5, gctStoneMat);

    // Projecting East & West Beaux-Arts corner pavilions framing the South 42nd St facade
    for (const px of [-44.5, 44.5]) {
      addBox(gct, 21.5, 22.5, 72.8, 11.0, gctStoneMat, px, 0);
      // Corner pavilion arched tall windows on south & east/west flanks
      addBox(gct, 7.6, 13.5, 1.2, 14.5, gctGlassMat, px, 36.2);
      // Corner copper mansard pavilion roof caps
      const pavRoof = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 11.5, 6.2, 4), gctCopperMat);
      pavRoof.position.set(px, 36.6, 26.5);
      pavRoof.rotation.y = Math.PI * 0.25;
      gct.add(pavRoof);
    }

    // Helper for clean upward semicircular arches extruded along Z (zero Euler surprises!)
    function makeArchGeo(radius, depth) {
      const s = new THREE.Shape();
      s.absarc(0, 0, radius, 0, Math.PI, false);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 18 });
      g.translate(0, 0, -depth * 0.5);
      return g;
    }

    // 3 MONUMENTAL RECESSED ARCHED PALLADIAN WINDOWS on South 42nd St Facade (+Z = +34..+36.5)!
    const winArchGeo = makeArchGeo(6.8, 1.4);
    for (const wx of [-22, 0, 22]) {
      // Recessed tall concourse glass pane
      addBox(gct, 13.6, 13.5, 1.4, 12.2, gctGlassMat, wx, 34.4);
      // True semicircular arched Palladian fanlight top curving up to y = 32.5m
      const archGlass = new THREE.Mesh(winArchGeo, gctGlassMat);
      archGlass.position.set(wx, 25.7, 34.4);
      gct.add(archGlass);

      // Sculpted projecting stone arch surround framing each Palladian fanlight
      const outerArc = new THREE.Shape();
      outerArc.absarc(0, 0, 7.6, 0, Math.PI, false);
      outerArc.lineTo(-6.8, 0);
      outerArc.absarc(0, 0, 6.8, Math.PI, 0, true);
      outerArc.closePath();
      const archRimGeo = new THREE.ExtrudeGeometry(outerArc, { depth: 1.5, bevelEnabled: false, curveSegments: 18 });
      archRimGeo.translate(0, 0, -0.75);
      const archRim = new THREE.Mesh(archRimGeo, gctStoneMat);
      archRim.position.set(wx, 25.7, 35.4);
      gct.add(archRim);

      // Fine vertical stone/bronze mullions inside each monumental Palladian window
      for (const mx of [-4.2, -1.4, 1.4, 4.2]) {
        const arcH = Math.sqrt(Math.max(0, 6.8 * 6.8 - mx * mx));
        addBox(gct, 0.52, 13.5 + arcH, 0.85, 12.2, gctStoneMat, wx + mx, 35.0);
      }
      // Horizontal transom bars
      for (const my of [16.8, 21.4, 25.7]) {
        addBox(gct, 13.8, 0.58, 0.9, my, gctStoneMat, wx, 35.0);
      }
    }

    // Paired monumental Corinthian Colonnade Piers framing the 3 grand arches!
    for (const cx of [-33.0, -11.0, 11.0, 33.0]) {
      for (const dx of [-1.45, 1.45]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.18, 20.5, 12), gctStoneMat);
        col.position.set(cx + dx, 21.8, 36.1);
        col.castShadow = true;
        gct.add(col);
      }
      addBox(gct, 5.2, 1.8, 3.2, 11.2, gctStoneMat, cx, 35.8); // Pedestal plinth
      addBox(gct, 5.4, 1.6, 3.4, 31.4, gctStoneMat, cx, 35.8); // Corinthian capital block
    }

    // East & West flank concourse Palladian arched windows (Vanderbilt & Lexington facades)
    for (const side of [-1, 1]) {
      for (const wz of [-16, 0, 16]) {
        addBox(gct, 1.4, 15.0, 10.5, 13.5, gctGlassMat, side * 53.2, wz);
        for (const mz of [-3.2, 0, 3.2]) {
          addBox(gct, 0.9, 15.0, 0.55, 13.5, gctStoneMat, side * 53.7, wz + mz);
        }
      }
    }

    // Grand projecting Beaux-Arts Entablature Cornice & Roof Parapet (32.5m -> 35.2m)
    addBox(gct, 112.4, 2.4, 74.4, 32.4, gctStoneMat);
    addParapetRim(gct, 111.0, 73.0, 34.8, 1.5, 1.4, gctStoneMat);

    // Oxidized Turquoise-Copper Hipped Mansard Roof over Main Concourse (34.8m -> 44.2m)!
    const hipGeo = new THREE.CylinderGeometry(1.0, 1.38, 9.4, 4);
    hipGeo.rotateY(Math.PI * 0.25);
    const hipRoof = new THREE.Mesh(hipGeo, gctCopperMat);
    hipRoof.scale.set(42.0, 1.0, 26.0);
    hipRoof.position.set(0, 39.5, -2.0);
    hipRoof.castShadow = true;
    gct.add(hipRoof);
    // Clerestory roof ridge skylight crest
    addBox(gct, 58, 2.2, 12, 43.2, gctCopperMat, 0, -2.0);
    addBox(gct, 54, 1.6, 8, 44.4, gctGlassMat, 0, -2.0);

    // ICONIC CENTRAL TIFFANY CLOCK PEDIMENT & EAGLE CREST (South facade crown, y = 34.8m -> 45.8m)!
    addBox(gct, 19.5, 6.2, 4.2, 34.8, gctStoneMat, 0, 35.8);
    // Sculpted arched triumphal pediment framing Mercury/Hercules/Minerva statuary group
    const pedArch = new THREE.Mesh(makeArchGeo(8.2, 4.0), gctStoneMat);
    pedArch.position.set(0, 38.0, 35.8);
    gct.add(pedArch);
    // Sculpted Mercury crowning peak + gilded Eagle crest!
    const mercuryMass = new THREE.Mesh(new THREE.ConeGeometry(3.2, 5.4, 6), gctStoneMat);
    mercuryMass.position.set(0, 46.8, 36.0);
    gct.add(mercuryMass);
    // Iconic Circular Backlit Tiffany Stained-Glass Clock (radius 2.4m!)
    const clockBezel = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 1.0, 20), gctGoldMat);
    clockBezel.rotation.x = Math.PI * 0.5;
    clockBezel.position.set(0, 38.4, 37.9);
    gct.add(clockBezel);
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 1.15, 20), gctGoldMat);
    clockFace.rotation.x = Math.PI * 0.5;
    clockFace.position.set(0, 38.4, 38.05);
    gct.add(clockFace);
    // Gleaming Grand Central Eagle crest perched beneath clock
    const eagleWings = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.1, 1.0), gctGoldMat);
    eagleWings.position.set(0, 35.3, 38.2);
    gct.add(eagleWings);

    // (Legacy placeholder stone Park Ave Viaduct ramp slab removed — replaced by real 1:1 3D elevatedHighways.js Pershing Square Viaduct!)

    // Dark-granite foundation apron (-2.40m..+0.05m) flush on 42nd St sidewalk
    addFoundationApron(gct, 110, 72, 0, 0);

    // 42nd Street Monumental Beaux-Arts Triple-Arched Concourse Portals beneath the Mercury Clock!
    // Nestled cleanly in the 3 grand arches below the y = 7.6m Park Ave Viaduct deck (x = -17, 0, +17)
    const gctPortalSpecs = [
      [0.0, 9.8, 7.15],
      [-17.0, 8.2, 7.0],
      [17.0, 8.2, 7.0],
    ];
    for (const [gx, gw, gh] of gctPortalSpecs) {
      const gp = addGrandRevolvingPortal(gct, gx, 36.0, 0, gw, gh, {
        frameMat: gctGoldMat,
        frameTint: 0x4c3b28,
        surroundMat: gctStoneMat,
        accentMat: gctGoldMat,
        style: "deco",
        revolvingCount: gx === 0 ? 2 : 1,
        canopyDepth: 2.3,
        canopyY: 3.65,
      });
      // Beaux-Arts semicircular limestone archivolt & radial bronze fanlight beneath the viaduct!
      const archR = gw * 0.34;
      const gctArch = new THREE.Mesh(makeSemicircularArchGeo(archR + 0.65, archR, 1.35), gctStoneMat);
      gctArch.position.set(0, 4.15, 0.85);
      gp.add(gctArch);
      for (let sp = 1; sp <= 5; sp++) {
        const a = (sp / 6) * Math.PI;
        addRibStrut(
          gp,
          new THREE.Vector3(0, 4.15, 0.72),
          new THREE.Vector3(Math.cos(a) * archR, 4.15 + Math.sin(a) * archR, 0.72),
          0.08,
          0.10,
          gctGoldMat,
          false,
          0x4c3b28
        );
      }
    }

    // Lexington Ave East & Vanderbilt Ave West Grand Concourse Portals
    addGrandRevolvingPortal(gct, 55.0, 0, Math.PI * 0.5, 15.0, 9.2, {
      frameMat: gctGoldMat,
      frameTint: 0x4c3b28,
      surroundMat: gctStoneMat,
      accentMat: gctGoldMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.0,
    });
    addGrandRevolvingPortal(gct, -55.0, 0, -Math.PI * 0.5, 15.0, 9.2, {
      frameMat: gctGoldMat,
      frameTint: 0x4c3b28,
      surroundMat: gctStoneMat,
      accentMat: gctGoldMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.0,
    });
  }

  // =========================================================================
  // 13. 30 ROCKEFELLER PLAZA (Comcast Building — 259.1m + Top of the Rock + Ice Rink!)
  // =========================================================================
  {
    // Placed at exact DoITT 30 Rockefeller Plaza parcel center (BIN 1076262)
    const rock = placeAt(40.75915, -73.97967, GRID_ROT);
    rock.name = "30_Rockefeller_Plaza";
    rock.userData = { heroBin: 1076262, heroName: "30 Rockefeller Plaza" };

    // 4 crisp architectural materials -> 4 draw calls total!
    const rockTrimMat = createWeatheredStoneMaterial({ color: 0xebe4d6, roughness: 0.80, metalness: 0.04, weathering: 0.58, seed: 13.1 });
    const rockDecoMat = createWeatheredStoneMaterial({
      color: 0xf0eae0,
      map: decoTex,
      emissive: 0xffe1a0,
      emissiveMap: decoEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.62,
      metricTile: [20, 44],
      roofMat: rockTrimMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 13.2,
    });

    // Clear sky-blue architectural glass (Top of the Rock observation decks + luminous Ice Rink!)
    const rockGlassMat = createImperfectGlassMaterial({
      color: 0xc2e2f7,
      emissive: 0xa6d8ff,
      roughness: 0.08,
      metalness: 0.56,
      envMapIntensity: 1.62,
      paneW: 2.0,
      paneH: 2.6,
      rollerWave: 0.80,
      iridescence: 0.32,
      nightEmissives,
      dayBase: 0.08,
      baseIntensity: 0.85,
      seed: 13.3,
    });

    // Gilded bronze Prometheus statue + warm rooftop crown uplighting accents
    const rockGoldMat = createPatinaMetalMaterial({
      color: 0xf0c858,
      emissive: 0xffd060,
      roughness: 0.22,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.38,
      nightEmissives,
      dayBase: 0.15,
      baseIntensity: 1.65,
      seed: 13.4,
    });

    // Broad 11-story limestone base podium (112m E-W x 54m N-S, 0 -> 42m)
    addBox(rock, 112, 44, 54, -2, rockDecoMat, -2, 0);
    addParapetRim(rock, 112.4, 54.4, 41.8, 1.6, 1.4, rockTrimMat, -2, 0);
    // Carved East Rockefeller Plaza Art Deco flanking piers framing the Grand Main Entrance Portal
    for (const ez of [-16, -11.5, 11.5, 16]) {
      addBox(rock, 2.2, 16, 1.6, 0, rockTrimMat, 54.4, ez);
    }

    // Iconic ultra-slender cascading East/West wedding-cake Art Deco slab (42m -> 259.1m EXACT!)
    // Shifts progressively West (-X) so the East face stepping down to the Ice Rink has the world-famous knife-edge cascade!
    const rockTiers = [
      // [lenEW, widthNS, yBot, yTop, offsetX]
      [98, 33.0,  42.0,  88.0,  -4.0],
      [84, 29.0,  88.0, 128.0,  -8.0],
      [70, 25.0, 128.0, 166.0, -11.5],
      [56, 22.0, 166.0, 200.0, -14.5],
      [42, 19.5, 200.0, 228.0, -17.0],
      [31, 17.5, 228.0, 245.5, -18.5],
      [22, 14.2, 245.5, 256.8, -19.5], // 67th-70th Floor Crown Core
    ];
    for (const [lw, wd, yb, yt, ox] of rockTiers) {
      addBox(rock, lw, yt - yb, wd, yb, rockDecoMat, ox, 0);
      addParapetRim(rock, lw + 0.4, wd + 0.4, yt - 0.3, 1.5, 1.0, rockTrimMat, ox, 0);
    }

    // Recessed vertical Art Deco limestone piers running cleanly up the broad North/South & prow faces!
    for (let px = -34; px <= 20; px += 6.0) {
      const hPier = px < -28 ? 164 : px < -6 ? 200 : px < 10 ? 164 : 124;
      addBox(rock, 1.4, hPier - 42, 26.2, 42, rockTrimMat, px, 0);
    }
    // Sharp stepped East prow blade ribs
    addBox(rock, 2.2, 214, 7.6, 42, rockTrimMat, -9.2, 0);

    // TOP OF THE ROCK Rooftop Glass Observation Decks (67th @ 245.5m, 69th @ 256.8m, 70th @ 259.1m EXACT!)
    addParapetRim(rock, 30.8, 17.3, 245.8, 2.3, 0.35, rockGlassMat, -18.5, 0);
    addBox(rock, 16.5, 2.0, 10.6, 256.8, rockTrimMat, -19.5, 0);
    addParapetRim(rock, 16.8, 10.9, 257.5, 1.6, 0.3, rockGlassMat, -19.5, 0);
    // Warm golden crown wash accent strips along Top of the Rock terraces
    addBox(rock, 31.4, 1.0, 17.9, 244.8, rockGoldMat, -18.5, 0);
    addBox(rock, 22.4, 0.9, 14.6, 256.0, rockGoldMat, -19.5, 0);

    // SUNKEN ROCKEFELLER PLAZA ICE RINK & GILDED PROMETHEUS STATUE (East front, lx = +62..+96!)
    const rinkX = 79.0;
    // Pale granite promenade surround & retaining steps
    addParapetRim(rock, 35.0, 29.0, 0.0, 1.8, 4.2, rockTrimMat, rinkX, 0);
    // Luminous ice-blue skating rink surface inside the sunken terrace
    addBox(rock, 26.8, 0.45, 20.8, 0.25, rockGlassMat, rinkX, 0);
    // West granite fountain wall + iconic gilded bronze Prometheus statue & golden ring!
    addBox(rock, 2.6, 5.2, 14.0, 0.2, rockTrimMat, 64.2, 0);
    const promRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.35, 8, 20), rockGoldMat);
    promRing.rotation.y = Math.PI * 0.5;
    promRing.position.set(66.1, 3.6, 0);
    rock.add(promRing);
    const promStatue = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 10), rockGoldMat);
    promStatue.scale.set(1.2, 1.5, 0.85);
    promStatue.position.set(66.5, 3.5, 0);
    rock.add(promStatue);
    // Crisp ceremonial flagpole masts framing the North & South Plaza overlooks
    for (let fx = 66; fx <= 92; fx += 6.5) {
      for (const fz of [-14.2, 14.2]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 11.5, 6), rockTrimMat);
        pole.position.set(fx, 7.2, fz);
        rock.add(pole);
      }
    }

    // Dark-granite foundation aprons (-2.40m..+0.05m) under 30 Rock podium & Rockefeller Plaza Ice Rink
    addFoundationApron(rock, 112, 54, -2, 0);
    addFoundationApron(rock, 35.0, 29.0, 79.0, 0);

    // Iconic East Rockefeller Plaza Art Deco Main Entrance with Sculpted Gold-Accented Wisdom Lintel!
    const rockEast = addGrandRevolvingPortal(rock, 54.0, 0, Math.PI * 0.5, 18.0, 12.2, {
      frameMat: rockGoldMat,
      frameTint: 0x4f3e27,
      surroundMat: rockTrimMat,
      accentMat: rockGoldMat,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.6,
      canopyY: 4.2,
    });
    // Sculpted gilded Art Deco "Wisdom" relief lintel frieze & stepped sunburst pediment above canopy!
    addTintedBox(rockEast, 15.2, 2.2, 0.45, 12.2, rockTrimMat, 0, 1.55, null, true);
    addTintedBox(rockEast, 11.4, 1.45, 0.35, 12.55, rockGoldMat, 0, 1.82, null, false);
    for (const rx of [-4.2, -2.1, 0, 2.1, 4.2]) {
      addTintedBox(rockEast, 0.32, 3.2, 0.32, 8.8, rockGoldMat, rx, 1.52, null, false);
    }

    // Sixth Avenue West Main Art Deco Entrance Portal
    addGrandRevolvingPortal(rock, -58.0, 0, -Math.PI * 0.5, 14.5, 10.2, {
      frameMat: rockGoldMat,
      frameTint: 0x4f3e27,
      surroundMat: rockTrimMat,
      accentMat: rockGoldMat,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.2,
      canopyY: 4.0,
    });
  }

  // =========================================================================
  // 14. ST. PATRICK'S CATHEDRAL (5th Ave & 50th–51st St — Exact 100.6m Twin Spires!)
  // =========================================================================
  {
    const stp = placeAt(40.758503, -73.976130, GRID_ROT);
    stp.name = "St_Patricks_Cathedral";
    stp.userData = { heroBin: 1081150, heroName: "St. Patrick's Cathedral" };

    const stainedGlassTex = makeStainedGlassTexture();

    // 4 crisp museum-grade Neo-Gothic materials -> 4 draw calls total!
    const stMarbleMat = createWeatheredStoneMaterial({
      color: 0xf4f0e8,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.54,
      seed: 14.1,
    });
    const stSlateMat = createWeatheredStoneMaterial({
      color: 0x3b444f,
      roughness: 0.72,
      metalness: 0.10,
      weathering: 0.55,
      envMapIntensity: 0.65,
      seed: 14.2,
    });
    const stGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stainedGlassTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: stainedGlassTex,
      emissiveIntensity: 0.14,
      roughness: 0.14,
      metalness: 0.45,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: stGlassMat, dayBase: 0.14, baseIntensity: 1.85 });

    const stBronzeGoldMat = createPatinaMetalMaterial({
      color: 0xcfa44e,
      roughness: 0.24,
      metalness: 0.82,
      patina: 0.08,
      patinaColor: 0x5c6858,
      envMapIntensity: 1.35,
      seed: 14.3,
    });

    // Helper: pitched triangular roof extruded along X (length) with cross-section in Z/Y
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

    // Helper: pitched triangular roof extruded along Z (for North/South transepts!)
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

    // Helper: circular Rose Window disc mapped cleanly onto left half of stainedGlassTex (u in [0.02..0.48])
    function makeRoseDiscGeo(radius) {
      const segs = 28;
      const g = new THREE.CylinderGeometry(radius, radius, 0.5, segs, 1, false);
      const pos = g.getAttribute("position");
      const uv = g.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        uv.setXY(i, 0.25 + (px / radius) * 0.225, 0.50 + (pz / radius) * 0.45);
      }
      uv.needsUpdate = true;
      return g;
    }

    // Helper: stained-glass lancet box mapped cleanly onto right half of stainedGlassTex (u in [0.54..0.96])
    function makeLancetBoxGeo(w, h, d) {
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, 0.54 + uv.getX(i) * 0.42, 0.04 + uv.getY(i) * 0.92);
      }
      uv.needsUpdate = true;
      return g;
    }

    // Helper: pointed Gothic gable wall plate (widthZ x h, thickness along X)
    function makePointedGableX(widthZ, heightY, thickX) {
      const s = new THREE.Shape();
      s.moveTo(-widthZ * 0.5, 0);
      s.lineTo(widthZ * 0.5, 0);
      s.lineTo(0, heightY);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: thickX, bevelEnabled: false });
      g.translate(0, 0, -thickX * 0.5);
      g.rotateY(Math.PI * 0.5);
      return g;
    }

    // Helper: gilded Latin cross finial
    function addGildedCross(x, yBase, z, height = 3.2) {
      addBox(stp, 0.34, height, 0.34, yBase, stBronzeGoldMat, x, z);
      addBox(stp, 0.34, 0.32, height * 0.56, yBase + height * 0.62, stBronzeGoldMat, x, z);
      addBox(stp, height * 0.56, 0.32, 0.34, yBase + height * 0.62, stBronzeGoldMat, x, z);
    }

    // 1. Raised Tuckahoe marble stylobate plinth & Fifth Ave Grand Granite Entrance Steps (y = -2.2 -> 1.4m)
    addBox(stp, 92, 3.6, 36.5, -2.2, stMarbleMat, -4, 0);
    addBox(stp, 20, 3.6, 51.5, -2.2, stMarbleMat, 3, 0); // Transept plinth
    addFoundationApron(stp, 92, 36.5, -4, 0);
    addFoundationApron(stp, 20, 51.5, 3, 0);
    addFoundationApron(stp, 13.5, 12.0, 48.2, 0);

    // Fifth Avenue Grand Granite Steps + Triple Deeply-Recessed Gothic Pointed-Arch Bronze Portals!
    addClassicalMonumentSteps(stp, -50.2, 0, -Math.PI * 0.5, 30.0, 7, 0.56, 0.20, {
      stoneMat: stMarbleMat,
      stoneTint: 0xc2bbb0,
      portalMat: stMarbleMat,
      bronzeMat: stBronzeGoldMat,
      bronzeTint: 0x5c4624,
      landingDepth: 1.4,
      portalZ: 0.0,
      portalCount: 3,
      portalSpacing: 11.2,
      portalWidth: 4.4,
      portalHeight: 6.2,
      archStyle: "pointed",
      doorVisionGlass: false,
    });

    // 2. Cruciform High Nave (x = -46 -> +36, wX = 82m, wZ = 15.6m) & Pitched Slate Roof (y = 26.8 -> 38.2m)
    addBox(stp, 82, 25.6, 15.6, 1.4, stMarbleMat, -5, 0);
    const naveRoof = new THREE.Mesh(makePitchedRoofAlongX(84.5, 16.4, 11.4), stSlateMat);
    naveRoof.position.set(-5, 26.8, 0);
    naveRoof.castShadow = true;
    stp.add(naveRoof);
    addBox(stp, 83.5, 0.9, 0.7, 37.9, stMarbleMat, -5, 0); // Carved marble ridge cresting

    // 3. North & South Side Aisles (x = -39 -> +35, z = ±12.6m) with lean-to pitched slate roofs
    for (const side of [-1, 1]) {
      addBox(stp, 74, 15.2, 9.6, 1.4, stMarbleMat, -2, side * 12.6);
      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(74.2, 0.6, 10.8), stSlateMat);
      aisleRoof.position.set(-2, 18.2, side * 12.6);
      aisleRoof.rotation.x = side * 0.36;
      aisleRoof.castShadow = true;
      stp.add(aisleRoof);
      // Marble cornice eaves along side aisle
      addBox(stp, 74.6, 1.1, 1.0, 16.0, stMarbleMat, -2, side * 17.2);
    }

    // 4. Rhythmic Side Buttresses, Flying Buttresses, Octagonal Pinnacle Spirelets & Stained-Glass Lancets!
    const buttressXs = [-33, -25, -17, -9, 16, 24, 32];
    for (const bx of buttressXs) {
      for (const side of [-1, 1]) {
        // Projecting stepped marble pier
        addBox(stp, 1.75, 17.6, 3.0, 1.4, stMarbleMat, bx, side * 18.2);
        addBox(stp, 1.45, 5.2, 1.6, 18.8, stMarbleMat, bx, side * 18.0);
        // Tapered octagonal Gothic pinnacle spirelet crowning every buttress
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.4, 8), stMarbleMat);
        pin.position.set(bx, 26.6, side * 18.0);
        pin.castShadow = true;
        stp.add(pin);
        // Flying buttress stone strut sweeping across side aisle up to clerestory
        addRibStrut(
          stp,
          new THREE.Vector3(bx, 18.4, side * 17.2),
          new THREE.Vector3(bx, 24.4, side * 7.8),
          0.95,
          1.25,
          stMarbleMat,
          true
        );
        // Clerestory wall pinnacle above nave cornice
        const cPin = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.8, 8), stMarbleMat);
        cPin.position.set(bx, 28.8, side * 7.8);
        stp.add(cPin);
      }
    }
    // Tall stained-glass lancets recessed cleanly between every nave & aisle buttress bay!
    const lancetXs = [-29, -21, -13, 20, 28];
    for (const lx of lancetXs) {
      for (const side of [-1, 1]) {
        // Lower aisle stained-glass lancet
        const aisleWin = new THREE.Mesh(makeLancetBoxGeo(3.4, 9.6, 0.6), stGlassMat);
        aisleWin.position.set(lx, 9.5, side * 17.35);
        stp.add(aisleWin);
        // Upper clerestory stained-glass lancet
        const clerWin = new THREE.Mesh(makeLancetBoxGeo(3.2, 5.8, 0.6), stGlassMat);
        clerWin.position.set(lx, 22.8, side * 7.82);
        stp.add(clerWin);
      }
    }

    // 5. North & South Transepts (x = +3m, wZ = 50.0m, wX = 18.0m) with Gables & Transept Rose Windows!
    addBox(stp, 18.0, 25.6, 50.0, 1.4, stMarbleMat, 3.0, 0);
    const transRoof = new THREE.Mesh(makePitchedRoofAlongZ(18.6, 51.0, 11.4), stSlateMat);
    transRoof.position.set(3.0, 26.8, 0);
    transRoof.castShadow = true;
    stp.add(transRoof);
    for (const side of [-1, 1]) {
      const tz = side * 25.0;
      // Steep triangular Neo-Gothic transept marble gable wall
      const tGable = new THREE.Mesh(makePitchedRoofAlongZ(18.4, 1.4, 14.2), stMarbleMat);
      tGable.position.set(3.0, 26.8, tz);
      stp.add(tGable);
      addGildedCross(3.0, 40.8, tz, 2.4);
      // Flanking transept corner turret buttresses & spirelets
      for (const tx of [-5.8, 11.8]) {
        addBox(stp, 2.4, 30.5, 2.6, 1.4, stMarbleMat, tx, tz);
        const tPin = new THREE.Mesh(new THREE.ConeGeometry(1.35, 8.2, 8), stMarbleMat);
        tPin.position.set(tx, 35.8, tz);
        stp.add(tPin);
      }
      // Transept stained-glass Rose Window + carved ring surround
      const tRose = new THREE.Mesh(makeRoseDiscGeo(3.15), stGlassMat);
      tRose.rotation.x = Math.PI * 0.5;
      tRose.position.set(3.0, 21.8, tz + side * 0.15);
      stp.add(tRose);
      const tRing = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.42, 8, 22), stMarbleMat);
      tRing.position.set(3.0, 21.8, tz + side * 0.35);
      stp.add(tRing);
      // Transept side portal bronze door
      addBox(stp, 4.4, 7.2, 0.7, 1.4, stBronzeGoldMat, 3.0, tz + side * 0.2);
    }

    // 6. East Semi-Octagonal Apse & Delicate Lady Chapel (x = +36 -> +55.5m, clear of Madison corner rectories!)
    const apseCore = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.8, 25.0, 8), stMarbleMat);
    apseCore.position.set(36.0, 13.9, 0);
    apseCore.castShadow = true;
    stp.add(apseCore);
    const apseCap = new THREE.Mesh(new THREE.ConeGeometry(10.0, 11.4, 8), stSlateMat);
    apseCap.position.set(36.0, 32.1, 0);
    stp.add(apseCap);
    // Projecting Lady Chapel along centerline (wZ = 12.0m, tucked cleanly between intact rectories!)
    addBox(stp, 13.5, 19.6, 12.0, 1.4, stMarbleMat, 48.2, 0);
    const chapelRoof = new THREE.Mesh(makePitchedRoofAlongX(14.0, 12.4, 7.8), stSlateMat);
    chapelRoof.position.set(48.2, 21.0, 0);
    stp.add(chapelRoof);
    for (const cz of [-5.8, 5.8]) {
      const cPin = new THREE.Mesh(new THREE.ConeGeometry(0.85, 6.2, 8), stMarbleMat);
      cPin.position.set(54.8, 23.6, cz);
      stp.add(cPin);
    }
    const eastWin = new THREE.Mesh(makeLancetBoxGeo(0.6, 10.5, 4.4), stGlassMat);
    eastWin.position.set(55.05, 11.2, 0);
    stp.add(eastWin);

    // 7. MONUMENTAL WEST ENTRANCE FACADE facing 5th Ave (x = -46 -> -50.4m, facing -X!)
    addBox(stp, 5.2, 31.0, 33.4, 1.4, stMarbleMat, -47.6, 0);
    // Central Steep Triangular West Gable (y = 31.4 -> 47.4m) + gilded cross!
    const westGable = new THREE.Mesh(makePointedGableX(16.6, 16.0, 2.2), stMarbleMat);
    westGable.position.set(-49.3, 31.4, 0);
    westGable.castShadow = true;
    stp.add(westGable);
    addGildedCross(-49.3, 47.2, 0, 3.0);

    // Steep Neo-Gothic Marble Wimperg Gablets crowning the 3 Recessed Pointed-Arch Bronze Portals!
    const portals = [
      [0, 5.2, 9.6, 16.4],       // Grand Central West Portal gablet
      [-11.2, 4.4, 8.8, 14.6],   // North Tower Portal gablet
      [11.2, 4.4, 8.8, 14.6],    // South Tower Portal gablet
    ];
    for (const [pz, pw, ph, gableH] of portals) {
      const wimperg = new THREE.Mesh(makePointedGableX(pw + 2.6, gableH - ph, 1.35), stMarbleMat);
      wimperg.position.set(-50.85, 1.4 + ph + 0.6, pz);
      stp.add(wimperg);
    }

    // GIANT SCULPTED STAINED-GLASS GOTHIC ROSE WINDOW (R = 4.15m, facing 5th Ave -X!)
    const roseX = -50.28;
    const roseY = 24.4;
    const westRose = new THREE.Mesh(makeRoseDiscGeo(4.15), stGlassMat);
    westRose.rotation.z = Math.PI * 0.5;
    westRose.position.set(roseX, roseY, 0);
    stp.add(westRose);
    // Deep carved white marble frame surround + 3D radial Gothic wheel tracery proud of glass face!
    const roseOuterRing = new THREE.Mesh(new THREE.TorusGeometry(4.32, 0.56, 8, 28), stMarbleMat);
    roseOuterRing.rotation.y = Math.PI * 0.5;
    roseOuterRing.position.set(roseX - 0.24, roseY, 0);
    stp.add(roseOuterRing);
    const roseInnerRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.22, 6, 18), stMarbleMat);
    roseInnerRing.rotation.y = Math.PI * 0.5;
    roseInnerRing.position.set(roseX - 0.36, roseY, 0);
    stp.add(roseInnerRing);
    for (let s = 0; s < 12; s++) {
      const a = (s / 12) * Math.PI * 2;
      addRibStrut(
        stp,
        new THREE.Vector3(roseX - 0.34, roseY, 0),
        new THREE.Vector3(roseX - 0.34, roseY + Math.cos(a) * 4.1, Math.sin(a) * 4.1),
        0.18,
        0.18,
        stMarbleMat,
        false
      );
    }

    // 8. ICONIC TWIN 100.6m OPENWORK OCTAGONAL MARBLE SPIRES (x = -45.2m, z = ±11.2m!)
    for (const tz of [-11.2, 11.2]) {
      const tx = -45.2;
      // Square 4-story Neo-Gothic bell tower base (y = 1.4 -> 47.0m)
      addBox(stp, 10.2, 45.6, 10.2, 1.4, stMarbleMat, tx, tz);
      // Stepped corner buttress piers running up all 4 corners of each tower
      for (const dx of [-4.9, 4.9]) {
        for (const dz of [-4.9, 4.9]) {
          addBox(stp, 2.0, 45.8, 2.0, 1.4, stMarbleMat, tx + dx, tz + dz);
          // Clustered Neo-Gothic corner turret pinnacles (y = 46.5 -> 61.8m)
          addBox(stp, 1.5, 6.2, 1.5, 46.5, stMarbleMat, tx + dx * 0.94, tz + dz * 0.94);
          const cornerSpire = new THREE.Mesh(new THREE.ConeGeometry(1.15, 9.2, 8), stMarbleMat);
          cornerSpire.position.set(tx + dx * 0.94, 57.2, tz + dz * 0.94);
          cornerSpire.castShadow = true;
          stp.add(cornerSpire);
        }
      }
      // Sculpted Gothic stringcourse cornice collars
      for (const cy of [16.5, 31.2, 46.2]) {
        addBox(stp, 11.6, 1.15, 11.6, cy, stMarbleMat, tx, tz);
      }
      // Recessed stained-glass / dark Gothic belfry lancets on all 4 tower faces
      for (const fy of [20.5, 35.5]) {
        const wWest = new THREE.Mesh(makeLancetBoxGeo(0.5, 7.6, 3.0), stGlassMat);
        wWest.position.set(tx - 5.15, fy + 3.8, tz);
        stp.add(wWest);
        const wSide = new THREE.Mesh(makeLancetBoxGeo(3.0, 7.6, 0.5), stGlassMat);
        wSide.position.set(tx, fy + 3.8, tz + Math.sign(tz) * 5.15);
        stp.add(wSide);
      }

      // Octagonal Openwork Lantern Stage (y = 46.5 -> 61.8m)
      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(4.25, 4.65, 15.3, 8), stMarbleMat);
      lantern.position.set(tx, 54.15, tz);
      lantern.rotation.y = Math.PI * 0.125;
      lantern.castShadow = true;
      stp.add(lantern);
      // 8 slender marble lantern shafts & delicate gothic gablets around octagonal drum
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 15.6, 6), stMarbleMat);
        col.position.set(tx + Math.cos(a) * 4.55, 54.2, tz + Math.sin(a) * 4.55);
        stp.add(col);
      }
      const lanternCrown = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.48, 6, 8), stMarbleMat);
      lanternCrown.rotation.x = Math.PI * 0.5;
      lanternCrown.position.set(tx, 61.6, tz);
      stp.add(lanternCrown);

      // Graceful Tapered Octagonal Openwork Marble Spire (y = 61.6 -> 97.4m!)
      const spireCone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 4.18, 35.8, 8), stMarbleMat);
      spireCone.position.set(tx, 61.6 + 17.9, tz);
      spireCone.rotation.y = Math.PI * 0.125;
      spireCone.castShadow = true;
      stp.add(spireCone);

      // 8 projecting diagonal crocketed marble spine ribs + horizontal traceried spire rings!
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI * 0.125;
        addRibStrut(
          stp,
          new THREE.Vector3(tx + Math.cos(a) * 4.35, 61.6, tz + Math.sin(a) * 4.35),
          new THREE.Vector3(tx + Math.cos(a) * 0.48, 97.4, tz + Math.sin(a) * 0.48),
          0.32,
          0.32,
          stMarbleMat,
          false
        );
      }
      for (let r = 1; r <= 4; r++) {
        const frac = r / 5;
        const ry = 61.6 + frac * 35.8;
        const rr = 4.2 * (1 - frac) + 0.45 * frac;
        const band = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.24, 6, 8), stMarbleMat);
        band.rotation.x = Math.PI * 0.5;
        band.position.set(tx, ry, tz);
        stp.add(band);
      }

      // Sculpted Marble Finial & Gilded Cross reaching EXACT 100.6m!
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.68, 8, 8), stMarbleMat);
      finial.position.set(tx, 97.5, tz);
      stp.add(finial);
      addGildedCross(tx, 97.4, tz, 3.2); // 97.4 + 3.2 = EXACT 100.6m!
    }
  }

  // =========================================================================
  // 15. NEW YORK PUBLIC LIBRARY (SCHWARZMAN BLDG) + BRYANT PARK TERRACE
  // =========================================================================
  {
    const nyplOrigin = latLonToLocal(40.753193, -73.982221);
    const nyplBaseY = sampleSidewalk(nyplOrigin.x, nyplOrigin.z);
    const nypl = placeAt(40.753193, -73.982221, GRID_ROT, nyplBaseY);
    nypl.name = "New_York_Public_Library";
    nypl.userData = { heroBin: 1034194, heroName: "New York Public Library" };

    // Helper: sample exact local terrain delta (relative to nyplBaseY) at any local (lx, lz)
    function nyplLocalGroundY(lx, lz) {
      const wx = nyplOrigin.x + lx * Math.cos(GRID_ROT) + lz * Math.sin(GRID_ROT);
      const wz = nyplOrigin.z - lx * Math.sin(GRID_ROT) + lz * Math.cos(GRID_ROT);
      return sampleTerrain(wx, wz) - nyplBaseY;
    }

    // 6 museum-grade Beaux-Arts + Bryant Park materials -> 6 draw calls total!
    const nyplMarbleMat = createWeatheredStoneMaterial({
      color: 0xf4f1ea,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.52,
      seed: 15.1,
    });
    const nyplRoofMat = createPatinaMetalMaterial({
      color: 0x5c8c80,
      roughness: 0.44,
      metalness: 0.36,
      patina: 0.76,
      patinaColor: 0x4c9684,
      envMapIntensity: 0.94,
      seed: 15.2,
    });
    const nyplGlassMat = createImperfectGlassMaterial({
      color: 0x7ea8c9,
      emissive: 0xffe09c,
      roughness: 0.09,
      metalness: 0.55,
      envMapIntensity: 1.58,
      paneW: 2.0,
      paneH: 3.2,
      rollerWave: 0.85,
      iridescence: 0.26,
      nightEmissives,
      baseIntensity: 1.45,
      seed: 15.3,
    });

    const nyplGraniteMat = createWeatheredStoneMaterial({
      color: 0xbcb5a8,
      roughness: 0.82,
      metalness: 0.04,
      weathering: 0.65,
      seed: 15.4,
    });
    const bryantLawnMat = new THREE.MeshStandardMaterial({
      color: 0x4b8f48,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });
    const nyplWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2c82ac,
      emissive: new THREE.Color(0x52aed8),
      emissiveIntensity: 0.06,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: nyplWaterMat, dayBase: 0.06, baseIntensity: 0.90 });

    // 1. Grand Vermont White Marble Stylobate Base & True Twin Interior Light-Court Plan!
    // Outer palace footprint: 114m along 5th Ave (Z) x 70m deep (X = -38 -> +32)
    addBox(nypl, 70, 4.6, 114, -2.4, nyplMarbleMat, -3, 0);

    // 5 perimeter & spine wings framing TWO true open-sky interior light courts (z = ±23.5m)!
    addBox(nypl, 22, 23.4, 114, 2.2, nyplMarbleMat, 21, 0);    // East 5th Ave Wing
    addBox(nypl, 23, 23.4, 114, 2.2, nyplMarbleMat, -26.5, 0); // West Bryant Park & Reading Room Wing
    addBox(nypl, 70, 23.4, 21, 2.2, nyplMarbleMat, -3, -46.5); // North 42nd St Wing
    addBox(nypl, 70, 23.4, 21, 2.2, nyplMarbleMat, -3, 46.5);  // South 40th St Wing
    addBox(nypl, 70, 23.4, 22, 2.2, nyplMarbleMat, -3, 0);     // Central Astor Hall Spine

    // Projecting Beaux-Arts corner pavilions + dentil entablature cornice + attic balustrade
    for (const px of [-36.5, 30.5]) {
      for (const pz of [-54.5, 54.5]) {
        addBox(nypl, 12.5, 25.0, 14.0, 2.2, nyplMarbleMat, px, pz);
      }
    }
    addBox(nypl, 73.2, 2.0, 117.2, 24.6, nyplMarbleMat, -3, 0); // Overhanging cornice
    addParapetRim(nypl, 71.2, 115.2, 26.6, 2.0, 1.4, nyplMarbleMat, -3, 0);
    // Interior courtyard parapet curbs framing both open light courts
    for (const cz of [-23.5, 23.5]) {
      addParapetRim(nypl, 25.2, 25.2, 26.6, 1.4, 1.1, nyplMarbleMat, -2.5, cz);
    }

    // Pitched Patinated Copper/Slate Beaux-Arts Mansard Roofs around all 4 wings!
    // Rotate geometry 45° BEFORE anisotropic scale so base aligns strictly axis-aligned (half-width ≈ 0.976 * scale)!
    const roofEGeo = new THREE.CylinderGeometry(1.0, 1.38, 6.4, 4);
    roofEGeo.rotateY(Math.PI * 0.25);
    const roofE = new THREE.Mesh(roofEGeo, nyplRoofMat);
    roofE.scale.set(10.6, 1.0, 56.5);
    roofE.position.set(21, 29.8, 0);
    roofE.castShadow = true;
    nypl.add(roofE);

    const roofNSGeo = new THREE.CylinderGeometry(1.0, 1.38, 6.0, 4);
    roofNSGeo.rotateY(Math.PI * 0.25);
    for (const wz of [-46.5, 46.5]) {
      const roofNS = new THREE.Mesh(roofNSGeo, nyplRoofMat);
      roofNS.scale.set(34.6, 1.0, 10.2);
      roofNS.position.set(-3, 29.6, wz);
      nypl.add(roofNS);
    }

    // Iconic Elevated Rose Main Reading Room Clerestory Pavilion overlooking Bryant Park (West wing!)
    addBox(nypl, 19.5, 7.2, 86.0, 25.6, nyplMarbleMat, -26.5, 0);
    for (let rz = -35; rz <= 35; rz += 10) {
      addBox(nypl, 0.9, 5.2, 6.2, 26.8, nyplGlassMat, -36.4, rz);
      addBox(nypl, 0.9, 5.2, 6.2, 26.8, nyplGlassMat, -16.6, rz);
    }
    const readRoofGeo = new THREE.CylinderGeometry(1.0, 1.36, 5.4, 4);
    readRoofGeo.rotateY(Math.PI * 0.25);
    const readRoof = new THREE.Mesh(readRoofGeo, nyplRoofMat);
    readRoof.scale.set(9.6, 1.0, 42.8);
    readRoof.position.set(-26.5, 35.5, 0);
    readRoof.castShadow = true;
    nypl.add(readRoof); // Peaks at ~38.2m exact DoITT height!

    // Classical Arched Windows & Pilaster Colonnettes on East, West, North & South Facades
    for (const wz of [-48, -38, -28, 28, 38, 48]) {
      addBox(nypl, 0.9, 13.5, 4.6, 8.8, nyplGlassMat, 32.15, wz);
      addBox(nypl, 1.2, 16.5, 1.1, 7.6, nyplMarbleMat, 32.3, wz - 3.6);
      addBox(nypl, 1.2, 16.5, 1.1, 7.6, nyplMarbleMat, 32.3, wz + 3.6);
    }
    for (let wz = -46; wz <= 46; wz += 11.5) {
      addBox(nypl, 0.9, 13.5, 5.4, 8.8, nyplGlassMat, -38.15, wz);
      addBox(nypl, 1.1, 16.5, 1.2, 7.6, nyplMarbleMat, -38.3, wz + 5.75);
    }
    for (const side of [-1, 1]) {
      for (const wx of [-28, -16, -4, 8, 20]) {
        addBox(nypl, 5.4, 13.5, 0.9, 8.8, nyplGlassMat, wx, side * 57.15);
      }
    }

    // 2. MONUMENTAL EAST ENTRANCE FACADE FACING 5TH AVE (+X = +32 -> +46.5m)!
    // Projecting Central Triumphal Portico Pavilion (wZ = 34m, x = +32..+38.5)
    addBox(nypl, 6.8, 24.0, 34.4, 2.2, nyplMarbleMat, 35.2, 0);
    addBox(nypl, 8.0, 4.8, 35.6, 25.4, nyplMarbleMat, 35.4, 0); // Sculptural attic entablature

    // 3 Grand Semicircular Arched Upper Portico Windows above the Bronze Entrance Portals (+X)
    const nyplArchRim = makeSemicircularArchGeo(3.9, 3.1, 1.6);
    nyplArchRim.rotateY(Math.PI * 0.5);
    const nyplArchGlass = makeSemicircularArchGeo(3.15, 0, 0.9);
    nyplArchGlass.rotateY(Math.PI * 0.5);
    for (const az of [-9.6, 0, 9.6]) {
      addBox(nypl, 0.9, 5.2, 6.3, 10.2, nyplGlassMat, 38.45, az);
      const aGlass = new THREE.Mesh(nyplArchGlass, nyplGlassMat);
      aGlass.position.set(38.45, 15.4, az);
      nypl.add(aGlass);
      const aRim = new THREE.Mesh(nyplArchRim, nyplMarbleMat);
      aRim.position.set(38.8, 15.4, az);
      nypl.add(aRim);
    }

    // 6 FLUTED CORINTHIAN MARBLE COLUMNS paired across the 5th Ave Triumphal Portico!
    const colZs = [-14.2, -11.4, -4.8, 4.8, 11.4, 14.2];
    for (const cz of colZs) {
      addBox(nypl, 2.4, 2.6, 2.4, 2.2, nyplMarbleMat, 39.2, cz); // Pedestal base
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.92, 16.4, 14), nyplMarbleMat);
      col.position.set(39.2, 4.8 + 8.2, cz);
      col.castShadow = true;
      nypl.add(col);
      // Corinthian capital abacus + allegorical classical statue crowning attic above each column!
      addBox(nypl, 2.3, 1.4, 2.3, 21.2, nyplMarbleMat, 39.2, cz);
      const statue = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 3.4, 8), nyplMarbleMat);
      statue.position.set(39.0, 31.8, cz);
      nypl.add(statue);
    }

    // Broad Terraced White Marble Staircase & 5th Ave Esplanade Plaza (framed cleanly between Patience & Fortitude!)
    addBox(nypl, 11.0, 4.2, 108.0, -2.0, nyplMarbleMat, 37.5, 0);
    addFoundationApron(nypl, 70, 114, -3, 0);
    addFoundationApron(nypl, 11.0, 108.0, 37.5, 0);

    addClassicalMonumentSteps(nypl, 43.0, 0, Math.PI * 0.5, 25.8, 11, 0.52, 0.20, {
      stoneMat: nyplMarbleMat,
      portalMat: nyplMarbleMat,
      bronzeMat: nyplGraniteMat,
      bronzeTint: 0x453726,
      cheekWidth: 1.15,
      landingDepth: 0.6,
      portalZ: -4.6,
      portalCount: 3,
      portalSpacing: 9.6,
      portalWidth: 5.4,
      portalHeight: 5.4,
      archStyle: "semicircular",
    });
    // Flanking curved marble wall fountains along East 5th Ave wings (z = ±34m)
    for (const fz of [-34.0, 34.0]) {
      const fRim = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 1.2, 16), nyplMarbleMat);
      fRim.position.set(34.5, 2.6, fz);
      nypl.add(fRim);
      const fWater = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.35, 16), nyplWaterMat);
      fWater.position.set(34.5, 3.15, fz);
      nypl.add(fWater);
    }

    // TWIN SCULPTED "PATIENCE" & "FORTITUDE" MARBLE LIONS flanking the 5th Ave Staircase!
    for (const lz of [-15.8, 15.8]) {
      const lx = 44.2;
      // Tall molded Beaux-Arts neoclassical marble lion pedestal
      addBox(nypl, 5.2, 1.0, 2.8, 1.4, nyplMarbleMat, lx, lz);
      addBox(nypl, 4.4, 2.4, 2.2, 2.4, nyplMarbleMat, lx, lz);
      addBox(nypl, 4.9, 0.55, 2.6, 4.8, nyplMarbleMat, lx, lz);
      // Sculpted recumbent marble lion silhouette facing East (+X) onto 5th Avenue!
      addBox(nypl, 2.8, 1.15, 1.25, 5.35, nyplMarbleMat, lx - 0.3, lz); // Reclining haunches & torso
      const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.92, 1), nyplMarbleMat);
      mane.scale.set(0.95, 1.05, 0.88);
      mane.position.set(lx + 0.95, 6.45, lz);
      nypl.add(mane);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.78), nyplMarbleMat);
      head.position.set(lx + 1.45, 6.62, lz);
      nypl.add(head);
      // Extended front marble paws resting proudly forward
      addBox(nypl, 1.25, 0.42, 0.38, 5.35, nyplMarbleMat, lx + 1.45, lz - 0.36);
      addBox(nypl, 1.25, 0.42, 0.38, 5.35, nyplMarbleMat, lx + 1.45, lz + 0.36);
    }

    // 3. BRYANT PARK TERRACE, MANICURED EMERALD LAWN & JOSEPHINE SHAW LOWELL MEMORIAL FOUNTAIN!
    // West library stone terrace & steps descending cleanly into Bryant Park (x = -38 -> -48m)
    const terrY = Math.max(nyplLocalGroundY(-42, 0), nyplLocalGroundY(-46, 0)) + 0.55;
    addBox(nypl, 9.5, 2.8, 96.0, terrY - 2.3, nyplGraniteMat, -42.5, 0);
    addParapetRim(nypl, 9.6, 96.2, terrY + 0.5, 1.05, 0.65, nyplMarbleMat, -42.5, 0);
    for (let st = 0; st < 4; st++) {
      addBox(nypl, 1.1, 1.4, 24.0, terrY - 1.2 - st * 0.22, nyplGraniteMat, -47.6 - st * 0.9, 0);
    }

    // Manicured Emerald Bryant Park Lawn bordered by crisp limestone curbs (x = -54 -> -116m, wZ = 56m)
    const lawnTopY =
      Math.max(
        nyplLocalGroundY(-55, -28),
        nyplLocalGroundY(-55, 28),
        nyplLocalGroundY(-115, -28),
        nyplLocalGroundY(-115, 28)
      ) + 0.46;
    // Crisp limestone lawn retaining curb frame rooted solidly below terrain (ZERO z-fighting!)
    addBox(nypl, 64.0, 2.2, 58.0, lawnTopY - 2.2, nyplGraniteMat, -85.0, 0);
    addBox(nypl, 60.4, 0.28, 54.4, lawnTopY - 0.14, bryantLawnMat, -85.0, 0);

    // ICONIC CIRCULAR GRANITE JOSEPHINE SHAW LOWELL MEMORIAL FOUNTAIN (West Fountain Terrace, x = -132m!)
    const fX = -132.0;
    const fBaseY = nyplLocalGroundY(fX, 0) + 0.46;
    // Circular stepped granite plaza terrace apron rooted cleanly into park terrain
    const fApron = new THREE.Mesh(new THREE.CylinderGeometry(11.4, 12.0, 2.2, 28), nyplGraniteMat);
    fApron.position.set(fX, fBaseY - 1.1, 0);
    nypl.add(fApron);
    // Wide circular molded black/grey granite outer basin rim (R = 6.4m)
    const fOuter = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.8, 1.2, 28), nyplGraniteMat);
    fOuter.position.set(fX, fBaseY + 0.6, 0);
    fOuter.castShadow = true;
    nypl.add(fOuter);
    // Sparkling sky-reflecting fountain water basin
    const fWater = new THREE.Mesh(new THREE.CylinderGeometry(5.65, 5.65, 0.32, 28), nyplWaterMat);
    fWater.position.set(fX, fBaseY + 1.08, 0);
    nypl.add(fWater);
    // Sculpted central granite stem + iconic wide flared granite lotus bowl + sparkling upper water jet!
    const fStem = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 2.1, 16), nyplGraniteMat);
    fStem.position.set(fX, fBaseY + 2.05, 0);
    nypl.add(fStem);
    const fBowl = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 1.05, 0.85, 20), nyplGraniteMat);
    fBowl.position.set(fX, fBaseY + 3.25, 0);
    fBowl.castShadow = true;
    nypl.add(fBowl);
    const fTopWater = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 0.22, 20), nyplWaterMat);
    fTopWater.position.set(fX, fBaseY + 3.62, 0);
    nypl.add(fTopWater);
    const fPlume = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.58, 2.2, 10), nyplWaterMat);
    fPlume.position.set(fX, fBaseY + 4.7, 0);
    nypl.add(fPlume);
  }

  // =========================================================================
  // 16. ONE VANDERBILT (42nd St & Madison Ave — Exact 427.0m Contemporary Supertall!)
  // =========================================================================
  {
    const ov = placeAt(40.752973, -73.978550, GRID_ROT);
    ov.name = "One_Vanderbilt";
    ov.userData = { heroBin: 1090825, heroName: "One Vanderbilt" };

    // Custom crystalline blue-silver glass & pearl glazed terracotta curtain wall textures
    const ovTex = makeFacadeTexture({
      bg: "#e6ebe6",
      win: "#6fa2c8",
      winDeep: "#3f6f94",
      mullion: "#eef0ec",
      sill: "#f4f5f0",
      cols: 10,
      rows: 18,
      winW: 0.78,
      winH: 0.80,
      verticalRibs: true,
      ribWidth: 0.14,
      horizontalBands: true,
      seedOffset: 7,
    });
    const ovEm = makeFacadeTexture({
      lit: "#fff0cf",
      cols: 10,
      rows: 18,
      winW: 0.78,
      winH: 0.80,
      isEmissive: true,
      seedOffset: 7,
    });
    const ovPbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.78,
      winH: 0.80,
      matRough: 0.44,
      matMetal: 0.12,
      winRough: 0.11,
      winMetal: 0.56,
    });

    // 4 crisp supertall materials -> 4 draw calls total!
    const ovTerraMat = createWeatheredStoneMaterial({
      color: 0xebeae4,
      roughness: 0.42,
      metalness: 0.12,
      weathering: 0.32,
      envMapIntensity: 0.85,
      seed: 16.1,
    });
    const ovCrownGlowMat = createImperfectGlassMaterial({
      color: 0xd8ebf8,
      emissive: 0xfff0d4,
      roughness: 0.07,
      metalness: 0.54,
      envMapIntensity: 1.65,
      paneW: 2.2,
      paneH: 3.4,
      rollerWave: 0.90,
      iridescence: 0.40,
      nightEmissives,
      dayBase: 0.14,
      baseIntensity: 2.15,
      seed: 16.2,
    });

    const ovGlassMat = createImperfectGlassMaterial({
      color: 0xd4e8f7,
      map: ovTex,
      roughnessMap: ovPbr,
      metalnessMap: ovPbr,
      emissive: 0xffefd0,
      emissiveMap: ovEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.68,
      paneW: 22 / 10,
      paneH: 52 / 18,
      rollerWave: 1.15,
      iridescence: 0.42,
      metricTile: [22, 52],
      roofMat: ovCrownGlowMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 16.3,
    });

    const ovSpireMat = createPatinaMetalMaterial({
      color: 0xeef3f8,
      roughness: 0.20,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.38,
      seed: 16.4,
    });

    // Helper: watertight tapered diagonally-crowned shaft (exact outward normals!)
    // c0=(x0,z1) SW, c1=(x1,z1) SE, c2=(x1,z0) NE, c3=(x0,z0) NW
    // topHeights = [ySW, ySE, yNE, yNW], tapering inward toward central spire axis (0,0)
    function addTaperedBevelShaft(x0, x1, z0, z1, yBot, topHeights, taperFrac) {
      const botPts = [
        [x0, z1],
        [x1, z1],
        [x1, z0],
        [x0, z0],
      ];
      const B = botPts.map(([bx, bz]) => new THREE.Vector3(bx, yBot, bz));
      const T = botPts.map(([bx, bz], i) => {
        const shrink = 1.0 - taperFrac * ((topHeights[i] - yBot) / 360.0);
        return new THREE.Vector3(bx * shrink, topHeights[i], bz * shrink);
      });

      const pos = [];
      function pushQuad(a, b, c, d) {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      }
      // 4 outward side curtain walls
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        pushQuad(B[i], B[j], T[j], T[i]);
      }
      // Diagonal sloped roof bevel (upward normal -> auto-routed to luminous ovCrownGlowMat!)
      pushQuad(T[0], T[1], T[2], T[3]);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, ovGlassMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      ov.add(mesh);

      // Crisp glazed pearl-white terracotta edge frames outlining every corner & diagonal crown bevel!
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        addRibStrut(ov, B[i], T[i], 0.95, 0.95, ovTerraMat, false);
        addRibStrut(ov, T[i], T[j], 1.15, 1.15, ovTerraMat, false);
      }
      // Rhythmic vertical glazed terracotta facade ribs along outer edges
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        for (const f of [0.25, 0.5, 0.75]) {
          const pB = new THREE.Vector3().lerpVectors(B[i], B[j], f);
          const pT = new THREE.Vector3().lerpVectors(T[i], T[j], f);
          addRibStrut(ov, pB, pT, 0.52, 0.52, ovTerraMat, false);
        }
      }
    }

    // 1. Sculpted Chamfered Base Podium (60m x 56m, y = -2 -> 42m) bowing toward Grand Central SE!
    addBox(ov, 60.0, 44.0, 56.0, -2.0, ovGlassMat, 0, 0);
    addFoundationApron(ov, 60.0, 56.0, 0, 0);
    // Diagonal Grand Central SE corner showcase colonnade & vertical glazed terracotta lobby fins
    for (let x = -28; x <= 28; x += 5.6) {
      const southBot = Math.abs(x) < 8.5 ? 11.8 : 0;
      addBox(ov, 0.9, 42.0 - southBot, 1.3, southBot, ovTerraMat, x, 28.4);
      addBox(ov, 0.9, 42.0, 1.3, 0, ovTerraMat, x, -28.4);
    }
    for (let z = -26; z <= 26; z += 5.2) {
      const eastBot = Math.abs(z) < 7.2 ? 11.0 : 0;
      addBox(ov, 1.3, 42.0 - eastBot, 0.9, eastBot, ovTerraMat, 30.4, z);
      addBox(ov, 1.3, 42.0, 0.9, 0, ovTerraMat, -30.4, z);
    }
    // 42nd Street South & Vanderbilt Ave East Grand Modern Glass-and-Steel Lobby Portals
    addGrandRevolvingPortal(ov, 0, 28.0, 0, 15.6, 11.4, {
      frameMat: ovSpireMat,
      surroundMat: ovTerraMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.2,
    });
    addGrandRevolvingPortal(ov, 30.0, 0, Math.PI * 0.5, 13.4, 10.6, {
      frameMat: ovSpireMat,
      surroundMat: ovTerraMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.1,
    });
    // Iconic diagonal chamfered structural entry struts on SE Grand Central corner (+X, +Z)
    addRibStrut(ov, new THREE.Vector3(14, 0, 28.6), new THREE.Vector3(30.6, 26, 28.6), 1.4, 1.4, ovTerraMat);
    addRibStrut(ov, new THREE.Vector3(30.6, 0, 10), new THREE.Vector3(30.6, 26, 28.6), 1.4, 1.4, ovTerraMat);
    addBox(ov, 61.2, 1.8, 57.2, 40.8, ovTerraMat, 0, 0); // Podium terracotta transition belt

    // 2. FOUR INTERLOCKING TAPERED DIAGONALLY-CROWNED SHAFTS spiraling gracefully upward!
    // Shaft 1 (SE quadrant, lowest — bows toward Grand Central!): peaks at 175.0m
    addTaperedBevelShaft(-4, 29.5, -4, 27.5, 42.0, [164, 148, 166, 175], 0.14);

    // Shaft 2 (SW quadrant, 42nd & Madison): peaks at 250.0m
    addTaperedBevelShaft(-29.5, 6, -6, 27.5, 42.0, [220, 238, 250, 236], 0.18);

    // Shaft 3 (NW quadrant, 43rd & Madison — SUMMIT observation deck tier!): peaks at 325.0m
    addTaperedBevelShaft(-29.5, 6, -27.5, 6, 42.0, [306, 325, 310, 292], 0.22);

    // Shaft 4 (NE main soaring pinnacle shaft): rises to 366.0m base of crystalline lantern!
    addTaperedBevelShaft(-15, 25.5, -26.5, 13.5, 42.0, [356, 352, 344, 366], 0.26);

    // SUMMIT One Vanderbilt cantilevered glass observation skybox ledges (~308m–322m)
    addBox(ov, 22.0, 2.2, 6.4, 308.0, ovCrownGlowMat, -12.0, 14.5);
    addBox(ov, 14.0, 3.6, 3.2, 310.2, ovCrownGlowMat, -10.0, 16.5);

    // 3. LUMINOUS BACKLIT CHAMPAGNE-WHITE CRYSTALLINE GLASS PINNACLE CROWN (358m -> 397.0m)!
    const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 15.6, 28.0, 4), ovCrownGlowMat);
    crownBase.rotation.y = Math.PI * 0.25;
    crownBase.position.set(1.5, 372.0, -4.0);
    crownBase.castShadow = true;
    ov.add(crownBase);

    const crownPeak = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 7.8, 11.0, 4), ovCrownGlowMat);
    crownPeak.rotation.y = Math.PI * 0.25;
    crownPeak.position.set(1.5, 391.5, -4.0);
    ov.add(crownPeak);

    // Crisp glazed terracotta chevron diagonal ribs wrapping the glowing crown lantern!
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      addRibStrut(
        ov,
        new THREE.Vector3(1.5 + Math.cos(a) * 15.6, 358.0, -4.0 + Math.sin(a) * 15.6),
        new THREE.Vector3(1.5 + Math.cos(a) * 2.6, 397.0, -4.0 + Math.sin(a) * 2.6),
        0.95,
        0.95,
        ovTerraMat,
        false
      );
    }
    // Glowing architectural crown halo collar at 397.0m
    const crownCollar = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 2.4, 16), ovCrownGlowMat);
    crownCollar.position.set(1.5, 397.0, -4.0);
    ov.add(crownCollar);

    // 4. SLENDER TAPERED STAINLESS-STEEL SPIRE reaching EXACT 427.0m!
    const ovSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 2.15, 30.0, 14), ovSpireMat);
    ovSpire.position.set(1.5, 397.0 + 15.0, -4.0);
    ov.add(ovSpire); // 397.0 + 30.0 = EXACT 427.0m!
  }

  // =========================================================================
  // 17. CENTRAL PARK BETHESDA TERRACE, BETHESDA FOUNTAIN & BOW BRIDGE
  // =========================================================================
  {
    const beth = placeAt(40.773856, -73.971010, GRID_ROT);
    beth.name = "Bethesda_Terrace";
    beth.userData = { heroBin: 1090516, heroName: "Bethesda Terrace" };

    // 5 rich Victorian Central Park materials shared across Terrace, Fountain & Bow Bridge -> 5 DC total!
    const sandstoneMat = createWeatheredStoneMaterial({
      color: 0xcab08a,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.72,
      seed: 17.1,
    });
    const granitePlazaMat = createWeatheredStoneMaterial({
      color: 0xb2aaa0,
      roughness: 0.82,
      metalness: 0.04,
      weathering: 0.65,
      seed: 17.2,
    });
    const fountainWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2c80a8,
      emissive: new THREE.Color(0x4ba4ce),
      emissiveIntensity: 0.06,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: fountainWaterMat, dayBase: 0.06, baseIntensity: 0.95 });

    const bronzeIronMat = createPatinaMetalMaterial({
      color: 0x45433f,
      roughness: 0.28,
      metalness: 0.82,
      patina: 0.24,
      patinaColor: 0x486e60,
      envMapIntensity: 1.35,
      seed: 17.3,
    });
    const arcadeLampMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c8,
      emissive: new THREE.Color(0xffc864),
      emissiveIntensity: 0.12,
      roughness: 0.20,
      metalness: 0.10,
      envMapIntensity: 1.0,
    });
    nightEmissives.push({ mat: arcadeLampMat, dayBase: 0.12, baseIntensity: 2.25 });

    // Lower plaza elevation safely above Central Park park-grass slope (+0.35m over Terrace terrain),
    // with deep rusticated sandstone retaining wall dropping to localY = -5.8m cleanly to The Lake edge!
    const plazaY = 0.35;
    const upperY = 6.45;

    // --- PART A: GRAND TWO-LEVEL HONEY-SANDSTONE BETHESDA TERRACE & ARCADE ---
    // Lower bluestone-granite Fountain Plaza (z = -4 -> -58m, wX = 54m) + deep lakefront retaining plinth
    addBox(beth, 54.0, 6.15, 54.0, plazaY - 6.15, sandstoneMat, 0, -31.0);
    addBox(beth, 51.6, 0.24, 51.6, plazaY - 0.12, granitePlazaMat, 0, -31.0);
    // North Lakefront carved sandstone promenade balustrade overlooking The Lake (z = -57.2m)
    addBox(beth, 54.0, 1.15, 1.2, plazaY, sandstoneMat, 0, -57.4);
    for (const px of [-26, -16, -6, 6, 16, 26]) {
      addBox(beth, 1.6, 1.65, 1.6, plazaY, sandstoneMat, px, -57.4);
      // Victorian bronze promenade lamp standards overlooking The Lake
      if (Math.abs(px) === 16 || Math.abs(px) === 6) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.4, 8), bronzeIronMat);
        post.position.set(px, plazaY + 2.8, -57.4);
        beth.add(post);
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), arcadeLampMat);
        globe.position.set(px, plazaY + 4.1, -57.4);
        beth.add(globe);
      }
    }

    // Upper Terrace Bridge Overlook & Open Vaulted Minton-Tile Bethesda Arcade (z = -4.2 -> +9.6m, wX = 52m)
    // Flanking East/West sandstone abutments & open vaulted stone arcade bridge span cleanly clear of Terrace Drive
    // (Terrace Drive passes openly at z >= +11.5m..+29m with ZERO road blockade!)
    addBox(beth, 8.6, upperY + 2.5, 13.6, -2.5, sandstoneMat, -21.7, 2.6); // West abutment pier
    addBox(beth, 8.6, upperY + 2.5, 13.6, -2.5, sandstoneMat, 21.7, 2.6);  // East abutment pier
    addFoundationApron(beth, 8.6, 13.6, -21.7, 2.6);
    addFoundationApron(beth, 8.6, 13.6, 21.7, 2.6);
    // Open bluestone floor running straight through Bethesda Arcade from Fountain Plaza to Terrace Drive!
    addBox(beth, 35.2, 0.28, 13.4, plazaY - 0.16, granitePlazaMat, 0, 2.6);
    // Upper Terrace Overlook bridge deck slab spanning cleanly over the open vaulted arcade (z = -4.4 .. +9.6m)
    addBox(beth, 52.8, 1.1, 14.0, upperY - 0.55, sandstoneMat, 0, 2.6);
    // Warm-lit Minton-Tile Coffered Arcade Ceiling Panel suspended OVERHEAD inside the open vaulted passage!
    addBox(beth, 34.8, 0.28, 11.4, upperY - 0.84, arcadeLampMat, 0, 2.6);

    // 5 True Carved Semicircular Romanesque Sandstone Arches on BOTH North (z = -3.2m) & South Rear Portal (z = +8.6m)
    // plus open interior vaulted arcade ribs & slender sandstone cross-piers!
    const arcadeArchGeo = makeSemicircularArchGeo(3.2, 2.45, 2.2);
    for (const az of [-3.2, 8.6]) {
      for (let i = -2; i <= 2; i++) {
        const ax = i * 6.8;
        const arch = new THREE.Mesh(arcadeArchGeo, sandstoneMat);
        arch.position.set(ax, plazaY + 3.05, az);
        arch.castShadow = true;
        beth.add(arch);
        // Spandrel wall above arch up to upper cornice
        addBox(beth, 6.8, 1.2, 2.2, upperY - 1.4, sandstoneMat, ax, az);
      }
      // 6 Carved Sandstone Arcade Piers with capitals framing the 5 open arches
      for (let i = -2; i <= 3; i++) {
        const px = (i - 0.5) * 6.8;
        addBox(beth, 1.85, 3.6, 2.4, plazaY, sandstoneMat, px, az);
        addBox(beth, 2.25, 0.65, 2.7, plazaY + 3.2, sandstoneMat, px, az);
      }
    }
    // Interior open vaulted transverse stone ribs & mid-arcade colonnade piers (z = +2.7m)
    for (let i = -1; i <= 2; i++) {
      const px = (i - 0.5) * 6.8;
      addBox(beth, 1.15, 4.9, 1.15, plazaY, sandstoneMat, px, 2.7);
      addBox(beth, 1.55, 0.45, 1.55, plazaY + 4.85, sandstoneMat, px, 2.7);
      // Overhead transverse sandstone vault rib tying North & South arcade arches
      addBox(beth, 1.1, 0.72, 11.8, upperY - 1.38, sandstoneMat, px, 2.7);
    }

    // Upper Terrace Overlook Balustrades (North overlooking Fountain & South framing Terrace Drive) + Central Balcony
    addBox(beth, 52.8, 1.15, 1.0, upperY + 0.55, sandstoneMat, 0, -3.8);
    addBox(beth, 52.8, 1.15, 1.0, upperY + 0.55, sandstoneMat, 0, 9.1);
    // Projecting central curved overlook balcony above the central arch
    const balc = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.2, 1.25, 16), sandstoneMat);
    balc.position.set(0, upperY + 0.45, -4.4);
    beth.add(balc);
    for (const bx of [-22, -12, -5.2, 5.2, 12, 22]) {
      addBox(beth, 1.4, 1.6, 1.4, upperY + 0.55, sandstoneMat, bx, -3.8);
      addBox(beth, 1.4, 1.6, 1.4, upperY + 0.55, sandstoneMat, bx, 9.1);
      if (Math.abs(bx) === 12 || Math.abs(bx) === 5.2) {
        const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.2, 8), bronzeIronMat);
        lPost.position.set(bx, upperY + 3.1, -3.8);
        beth.add(lPost);
        const lGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), arcadeLampMat);
        lGlobe.position.set(bx, upperY + 4.35, -3.8);
        beth.add(lGlobe);
      }
    }
    // Flanking South Upper Terrace pilaster piers strictly along z = +9.1m (keeping Terrace Drive z >= 12.5m 100% unobstructed!)
    for (const sx of [-24.8, 24.8]) {
      addBox(beth, 2.2, 2.1, 2.2, upperY + 0.55, sandstoneMat, sx, 9.1);
      const sPost = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.1, 8), bronzeIronMat);
      sPost.position.set(sx, upperY + 3.6, 9.1);
      beth.add(sPost);
      const sGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 8), arcadeLampMat);
      sGlobe.position.set(sx, upperY + 4.8, 9.1);
      beth.add(sGlobe);
    }

    // TWIN GRAND SWEEPING STONE STAIRCASES descending symmetrically East & West to the Fountain Plaza!
    for (const side of [-1, 1]) {
      // Upper sweeping flight descending North (-Z) along x = ±22.5m from Upper Terrace to Mid-Landing
      const stepsUpper = 10;
      for (let s = 0; s < stepsUpper; s++) {
        const f = (s + 0.5) / stepsUpper;
        const sy = upperY - f * (upperY - plazaY - 2.4);
        const sz = -2.0 - f * 15.0;
        addBox(beth, 6.8, sy - plazaY + 0.2, 1.65, plazaY - 0.2, sandstoneMat, side * 22.8, sz);
      }
      // Mid-landing terrace balcony + carved sandstone balustrade & Victorian bronze lamp
      addBox(beth, 8.4, 2.6, 7.2, plazaY - 0.2, sandstoneMat, side * 22.8, -20.2);
      addBox(beth, 8.6, 1.15, 0.9, plazaY + 2.4, sandstoneMat, side * 22.8, -23.5);
      // Grand lower flight turning inward toward the Fountain Plaza!
      const stepsLower = 6;
      for (let s = 0; s < stepsLower; s++) {
        const f = (s + 0.5) / stepsLower;
        const sy = plazaY + 2.4 * (1 - f);
        const sx = side * (18.6 - f * 5.6);
        addBox(beth, 1.1, sy - plazaY + 0.2, 6.6, plazaY - 0.2, sandstoneMat, sx, -20.2);
      }
      // Carved sandstone stepped cheek walls descending cleanly alongside the upper & lower stairs!
      for (let w = 0; w < 5; w++) {
        const wf = (w + 0.5) / 5;
        const wy = upperY - wf * (upperY - plazaY - 2.4) + 1.15;
        const wz = -2.2 - wf * 15.2;
        addBox(beth, 1.15, wy - plazaY + 0.2, 3.2, plazaY - 0.2, sandstoneMat, side * 26.4, wz);
        addBox(beth, 1.0, wy - plazaY + 0.2, 3.2, plazaY - 0.2, sandstoneMat, side * 19.2, wz);
      }
      addBox(beth, 1.25, 3.7, 7.6, plazaY - 0.2, sandstoneMat, side * 26.4, -20.2);
      const stairLampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.24, 2.3, 8), bronzeIronMat);
      stairLampPost.position.set(side * 26.2, plazaY + 4.4, -23.4);
      beth.add(stairLampPost);
      const stairLampGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), arcadeLampMat);
      stairLampGlobe.position.set(side * 26.2, plazaY + 5.7, -23.4);
      beth.add(stairLampGlobe);
    }

    // --- ICONIC CIRCULAR TIERED GRANITE BETHESDA FOUNTAIN + BRONZE "ANGEL OF THE WATERS" ---
    const fZ = -32.0;
    // Stepped circular granite outer curb & molded fountain basin (R = 9.2m)
    const outerCurb = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.8, 0.45, 32), granitePlazaMat);
    outerCurb.position.set(0, plazaY + 0.22, fZ);
    beth.add(outerCurb);
    const basinRim = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 9.6, 1.15, 32), granitePlazaMat);
    basinRim.position.set(0, plazaY + 0.62, fZ);
    basinRim.castShadow = true;
    beth.add(basinRim);
    // Sparkling cerulean Bethesda Fountain water basin
    const mainPool = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.4, 0.35, 32), fountainWaterMat);
    mainPool.position.set(0, plazaY + 1.08, fZ);
    beth.add(mainPool);

    // Sculpted central granite pedestal + 4 bronze cherub scroll supports + broad upper granite lotus basin!
    const pedBase = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 2.3, 16), granitePlazaMat);
    pedBase.position.set(0, plazaY + 2.15, fZ);
    beth.add(pedBase);
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + Math.PI * 0.25;
      const cherub = new THREE.Mesh(new THREE.SphereGeometry(0.62, 8, 8), bronzeIronMat);
      cherub.scale.set(0.85, 1.35, 0.85);
      cherub.position.set(Math.cos(a) * 1.95, plazaY + 2.35, fZ + Math.sin(a) * 1.95);
      beth.add(cherub);
    }
    const upperBasin = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 1.45, 0.95, 24), granitePlazaMat);
    upperBasin.position.set(0, plazaY + 3.55, fZ);
    upperBasin.castShadow = true;
    beth.add(upperBasin);
    const upperWater = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 0.24, 24), fountainWaterMat);
    upperWater.position.set(0, plazaY + 3.96, fZ);
    beth.add(upperWater);
    // Delicate shimmering cascading water veil streams spilling from upper lotus basin to main pool!
    for (let w = 0; w < 8; w++) {
      const a = (w / 8) * Math.PI * 2;
      const veil = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.18, 2.55, 6), fountainWaterMat);
      veil.position.set(Math.cos(a) * 3.45, plazaY + 2.45, fZ + Math.sin(a) * 3.45);
      beth.add(veil);
    }

    // SCULPTED BRONZE "ANGEL OF THE WATERS" STATUE atop Bethesda Fountain!
    const angelPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, 1.1, 12), bronzeIronMat);
    angelPlinth.position.set(0, plazaY + 4.45, fZ);
    beth.add(angelPlinth);
    const angelRobe = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.82, 2.4, 12), bronzeIronMat);
    angelRobe.position.set(0, plazaY + 6.1, fZ);
    angelRobe.castShadow = true;
    beth.add(angelRobe);
    const angelTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 1.1, 10), bronzeIronMat);
    angelTorso.position.set(0, plazaY + 7.75, fZ);
    beth.add(angelTorso);
    const angelHead = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), bronzeIronMat);
    angelHead.position.set(0, plazaY + 8.62, fZ);
    beth.add(angelHead);
    // Outstretched swept bronze angel wings (±2.25m wingspan, unmistakable silhouette!)
    for (const side of [-1, 1]) {
      const wingMain = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.92, 0.22), bronzeIronMat);
      wingMain.position.set(side * 1.15, plazaY + 8.15, fZ + 0.35);
      wingMain.rotation.z = side * 0.42;
      wingMain.rotation.y = -side * 0.28;
      wingMain.castShadow = true;
      beth.add(wingMain);
      const wingTip = new THREE.Mesh(new THREE.ConeGeometry(0.44, 1.45, 4), bronzeIronMat);
      wingTip.position.set(side * 2.15, plazaY + 8.58, fZ + 0.65);
      wingTip.rotation.z = -side * 1.18;
      beth.add(wingTip);
    }
    // Raised right blessing arm reaching outward over the basin
    addRibStrut(
      beth,
      new THREE.Vector3(0.35, plazaY + 8.0, fZ),
      new THREE.Vector3(0.75, plazaY + 8.75, fZ - 0.85),
      0.18,
      0.18,
      bronzeIronMat,
      false
    );

    // --- PART B: BOW BRIDGE (Graceful 26.5m Low-Arched Cast-Iron Bridge over The Lake!) ---
    // Exact @gis-micro crossing: midpoint (1170.6, 12.07, -3034.0), North bank [1164.2,-3047.6] -> South bank [1177.1,-3020.5]
    beth.updateMatrixWorld(true);
    const invBeth = beth.matrixWorld.clone().invert();
    const bowWorldPos = new THREE.Vector3(1170.6, 12.07, -3034.0);
    const bowLocalPos = bowWorldPos.clone().applyMatrix4(invBeth);
    const bowWorldRotY = Math.atan2(-27.1, 12.9);

    const bow = new THREE.Group();
    bow.position.copy(bowLocalPos);
    bow.rotation.y = bowWorldRotY - GRID_ROT;
    beth.add(bow);

    const span = 26.5;
    const halfSpan = span * 0.5; // 13.25m
    const bridgeW = 4.6;
    const deckCurveY = (x) => {
      const u = Math.min(1.0, Math.abs(x) / halfSpan);
      return 1.38 + 1.48 * (1.0 - u * u); // Springs at +1.38m (13.45m), arches to +2.86m (14.93m) above 12.07m water!
    };
    const archRibY = (x) => {
      const u = Math.min(1.0, Math.abs(x) / halfSpan);
      return 0.48 + 1.92 * (1.0 - u * u); // Intrados clears 12.07m Lake water cleanly by +0.48m -> +2.40m!
    };

    // 1. Classical Rusticated Stone Abutments, Wing Walls & Approach Steps (rooted cleanly down to y = -5.8m!)
    for (const side of [-1, 1]) {
      const ax = side * (halfSpan + 2.2); // ±15.45m
      // Solid sandstone masonry abutment pier rooted deeply below underwater lake shore banks!
      addBox(bow, 4.8, 7.6, 6.8, -5.8, sandstoneMat, ax, 0);
      addBox(bow, 5.2, 0.55, 7.3, 1.55, sandstoneMat, ax, 0); // Molded stone coping cap
      // Sloped stone bank approaches connecting seamlessly onto Cherry Hill & The Ramble shores
      addBox(bow, 4.6, 6.4, 5.4, -5.8, sandstoneMat, side * (halfSpan + 6.4), 0);
      // 4 Iconic Victorian Cast-Iron Ornamental Planter Urns crowning the stone abutments!
      for (const uz of [-2.85, 2.85]) {
        const urnBase = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 0.72, 10), sandstoneMat);
        urnBase.position.set(side * (halfSpan + 0.6), 2.35, uz);
        bow.add(urnBase);
        const urnBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.34, 0.75, 12), bronzeIronMat);
        urnBowl.position.set(side * (halfSpan + 0.6), 3.05, uz);
        bow.add(urnBowl);
      }
    }

    // 2. Gently Arched Pedestrian Walkway Deck (18 smooth segments across the 26.5m arch)
    const deckSegs = 18;
    for (let i = 0; i < deckSegs; i++) {
      const x0 = -halfSpan + (i / deckSegs) * span;
      const x1 = -halfSpan + ((i + 1) / deckSegs) * span;
      const y0 = deckCurveY(x0);
      const y1 = deckCurveY(x1);
      const xm = (x0 + x1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(x1 - x0, y1 - y0);
      const tilt = Math.atan2(y1 - y0, x1 - x0);

      const plank = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.14, 0.42, bridgeW), sandstoneMat);
      plank.position.set(xm, ym, 0);
      plank.rotation.z = tilt;
      plank.castShadow = true;
      plank.receiveShadow = true;
      bow.add(plank);
    }

    // 3. Sweeping Low Cast-Iron Arch Ribs, Interlocking Circle Spandrels & Delicate Openwork Balustrades!
    for (const sz of [-bridgeW * 0.48, bridgeW * 0.48]) {
      const archPts = [];
      const deckRailPts = [];
      const topHandrailPts = [];
      const railH = 1.15;
      for (let i = 0; i <= 24; i++) {
        const x = -halfSpan + (i / 24) * span;
        archPts.push(new THREE.Vector3(x, archRibY(x), sz));
        deckRailPts.push(new THREE.Vector3(x, deckCurveY(x) + 0.24, sz));
        topHandrailPts.push(new THREE.Vector3(x, deckCurveY(x) + railH, sz));
      }
      // Main low elliptical cast-iron arch chord
      const archTube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 28, 0.24, 6, false),
        bronzeIronMat
      );
      archTube.castShadow = true;
      bow.add(archTube);
      // Curved iron fascia girder under walkway edge + continuous curved top balustrade handrail
      bow.add(
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(deckRailPts), 28, 0.12, 6, false), bronzeIronMat)
      );
      bow.add(
        new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topHandrailPts), 28, 0.10, 6, false), bronzeIronMat)
      );

      // Signature Bow Bridge interlocking cast-iron circular spandrel rings between arch & deck!
      for (let sx = -halfSpan + 1.4; sx <= halfSpan - 1.4; sx += 2.15) {
        const yArch = archRibY(sx);
        const yDeck = deckCurveY(sx);
        const gap = yDeck - yArch;
        if (gap > 0.48) {
          const ringR = Math.min(0.44, gap * 0.44);
          const spRing = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.065, 5, 10), bronzeIronMat);
          spRing.position.set(sx, (yArch + yDeck) * 0.5, sz);
          bow.add(spRing);
        }
      }

      // Delicate Victorian cast-iron vertical balusters & ornamental oval medallions along balustrade!
      const balCount = 20;
      for (let b = 0; b <= balCount; b++) {
        const bx = -halfSpan + (b / balCount) * span;
        const by = deckCurveY(bx);
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(b % 4 === 0 ? 0.075 : 0.045, b % 4 === 0 ? 0.085 : 0.045, railH, 5),
          bronzeIronMat
        );
        post.position.set(bx, by + railH * 0.5 + 0.12, sz);
        bow.add(post);
        if (b < balCount && b % 2 === 0) {
          const mx = bx + (span / balCount) * 0.5;
          const my = deckCurveY(mx) + railH * 0.56;
          const oval = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 5, 8), bronzeIronMat);
          oval.scale.set(1.25, 0.82, 1.0);
          oval.position.set(mx, my, sz);
          bow.add(oval);
        }
      }
    }
  }

  // =========================================================================
  // 18. CENTRAL PARK TOWER (217 W 57th St — Exact 472.4m Western Hemisphere Tallest Residential!)
  // =========================================================================
  {
    const cpt = placeAt(40.766442, -73.981062, GRID_ROT);
    cpt.name = "Central_Park_Tower";
    cpt.userData = { heroBin: 1090180, heroName: "Central Park Tower" };

    // Sleek ultra-clear blue-silver curtain wall + rhythmic brushed steel fins + lit white crown -> 3 DC!
    const cptTex = makeFacadeTexture({
      bg: "#d0e2f0",
      win: "#5b92bd",
      winDeep: "#325e84",
      mullion: "#e6f0f8",
      sill: "#eff6fc",
      cols: 12,
      rows: 22,
      winW: 0.84,
      winH: 0.82,
      verticalRibs: true,
      ribWidth: 0.11,
      horizontalBands: true,
      seedOffset: 18,
    });
    const cptEm = makeFacadeTexture({
      lit: "#fff0cf",
      cols: 12,
      rows: 22,
      winW: 0.84,
      winH: 0.82,
      isEmissive: true,
      seedOffset: 18,
    });
    const cptPbr = makeFacadePbrMap({
      cols: 12,
      rows: 22,
      winW: 0.84,
      winH: 0.82,
      matRough: 0.24,
      matMetal: 0.78,
      winRough: 0.09,
      winMetal: 0.62,
    });

    const cptSteelMat = createPatinaMetalMaterial({
      color: 0xeaf1f8,
      roughness: 0.20,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.40,
      seed: 18.1,
    });
    const cptGlassMat = createImperfectGlassMaterial({
      color: 0xd8ecfa,
      map: cptTex,
      roughnessMap: cptPbr,
      metalnessMap: cptPbr,
      emissive: 0xfff0cc,
      emissiveMap: cptEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.72,
      paneW: 22 / 12,
      paneH: 54 / 22,
      rollerWave: 1.15,
      iridescence: 0.42,
      metricTile: [22, 54],
      roofMat: cptSteelMat,
      nightEmissives,
      baseIntensity: 1.2,
      seed: 18.2,
    });

    const cptCrownMat = createImperfectGlassMaterial({
      color: 0xf4f9ff,
      emissive: 0xdcf0ff,
      roughness: 0.08,
      metalness: 0.46,
      envMapIntensity: 1.62,
      paneW: 2.2,
      paneH: 3.6,
      rollerWave: 0.85,
      iridescence: 0.35,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.25,
      seed: 18.3,
    });

    // 1. 7-Story Nordstrom Flagship Podium (fits notched DoITT footprint cleanly, -2.5m -> 42m!)
    addBox(cpt, 58.0, 44.5, 58.0, -2.5, cptGlassMat, 3.0, 0.0);
    addBox(cpt, 24.0, 44.5, 22.0, -2.5, cptGlassMat, -28.0, 5.0); // Broadway corner retail wing
    addFoundationApron(cpt, 58.0, 58.0, 3.0, 0.0);
    addFoundationApron(cpt, 24.0, 22.0, -28.0, 5.0);
    addBox(cpt, 59.4, 2.0, 59.4, 40.6, cptSteelMat, 3.0, 0.0); // Crisp podium stainless soffit belt
    // Iconic undulating vertical fluted stainless-steel storefront fins along 57th St (+Z) & Broadway (-X)
    for (let x = -24; x <= 30; x += 3.6) {
      const sBot = x > -4.2 && x < 12.2 ? 10.6 : 0;
      addBox(cpt, 0.45, 42.0 - sBot, 1.35, sBot, cptSteelMat, x, 29.4);
      addBox(cpt, 0.45, 42.0, 1.35, 0, cptSteelMat, x, -29.4);
    }
    // West 57th St & Broadway Grand Flagship Double-Height Glass & Steel Portals
    addGrandRevolvingPortal(cpt, 4.0, 29.0, 0, 15.2, 10.2, {
      frameMat: cptSteelMat,
      surroundMat: cptSteelMat,
      surroundTint: 0x3b444e,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(cpt, -40.0, 5.0, -Math.PI * 0.5, 12.6, 9.2, {
      frameMat: cptSteelMat,
      surroundMat: cptSteelMat,
      surroundTint: 0x3b444e,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.8,
      canopyY: 3.9,
    });

    // 2. Lower Tower Shaft (42m -> 90m) recessed west of Art Students League before the famous cantilever!
    addBox(cpt, 40.0, 48.0, 44.0, 42.0, cptGlassMat, -2.0, -4.0);

    // 3. Signature EASTWARD CANTILEVER (+14m jutting dramatically over Art Students League!) & Stepped Supertall Massing
    // Main cantilevered blue-silver glass shaft (90m -> 218m)
    addBox(cpt, 48.0, 128.0, 42.0, 90.0, cptGlassMat, 12.0, -4.0);
    addBox(cpt, 49.0, 2.6, 42.8, 89.0, cptSteelMat, 12.0, -4.0); // Bold cantilever soffit truss fascia!
    addParapetRim(cpt, 48.6, 42.4, 217.6, 1.6, 1.1, cptSteelMat, 12.0, -4.0);

    // Upper stepped glass massing blocks stepping gracefully inward (218m -> 446m)
    const cptTiers = [
      // [wX, dZ, yBot, yTop, cx, cz]
      [42.0, 38.0, 218.0, 304.0, 9.5, -5.0],
      [36.0, 34.0, 304.0, 382.0, 7.5, -6.0],
      [31.0, 29.5, 382.0, 446.0, 5.5, -6.5],
    ];
    for (const [w, d, yb, yt, cx, cz] of cptTiers) {
      addBox(cpt, w, yt - yb, d, yb, cptGlassMat, cx, cz);
      addParapetRim(cpt, w + 0.5, d + 0.5, yt - 0.3, 1.8, 1.0, cptSteelMat, cx, cz);
    }

    // Rhythmic vertical brushed stainless-steel racing fins & horizontal setback bands up all 4 faces!
    for (let fx = -8; fx <= 18; fx += 5.2) {
      addBox(cpt, 0.65, 356.0, 30.8, 90.0, cptSteelMat, fx, -6.5);
    }
    for (let fz = -19; fz <= 6; fz += 5.0) {
      addBox(cpt, 32.4, 356.0, 0.65, 90.0, cptSteelMat, 5.5, fz);
    }
    // Mechanical wind-floor stainless louver slots at ~165m, ~262m, ~348m, ~416m
    for (const my of [165, 262, 348, 416]) {
      const mw = my < 218 ? 48.8 : my < 304 ? 42.6 : my < 382 ? 36.6 : 31.6;
      const md = my < 218 ? 42.6 : my < 304 ? 38.6 : my < 382 ? 34.6 : 30.2;
      const mx = my < 218 ? 12.0 : my < 304 ? 9.5 : my < 382 ? 7.5 : 5.5;
      const mz = my < 218 ? -4.0 : my < 304 ? -5.0 : my < 382 ? -6.0 : -6.5;
      addBox(cpt, mw, 4.4, md, my, cptSteelMat, mx, mz);
    }

    // 4. Illuminated White Rooftop Glass Parapet Crown reaching EXACT 472.4m!
    addBox(cpt, 30.8, 25.0, 29.2, 446.0, cptCrownMat, 5.5, -6.5);
    // Crisp stainless vertical crown louvers & razor-sharp top parapet rim at EXACT 472.4m
    addParapetRim(cpt, 31.4, 29.8, 470.8, 1.6, 1.1, cptSteelMat, 5.5, -6.5);
    for (let fx = -8.5; fx <= 19.5; fx += 4.6) {
      addBox(cpt, 0.42, 26.4, 30.0, 446.0, cptSteelMat, fx, -6.5);
    }
    for (let fz = -20; fz <= 7; fz += 4.5) {
      addBox(cpt, 31.6, 26.4, 0.42, 446.0, cptSteelMat, 5.5, fz);
    }
  }

  // =========================================================================
  // 19. 111 WEST 57TH STREET / STEINWAY TOWER (Exact 435.3m, 1:24 World's Most Slender!)
  // =========================================================================
  {
    const stw = placeAt(40.764957, -73.977560, GRID_ROT);
    stw.name = "Steinway_Tower_111W57";
    stw.userData = { heroBin: 1023728, heroName: "111 West 57th Street" };

    // 4 museum-grade materials: ultra-clear N/S glass, ivory terracotta flanks/Steinway Hall, burnished bronze filigree, lit crown!
    const stwGlassTex = makeFacadeTexture({
      bg: "#bed6e8",
      win: "#5582a8",
      winDeep: "#2c4f6e",
      mullion: "#d8c29d",
      sill: "#e4d2b0",
      cols: 8,
      rows: 22,
      winW: 0.86,
      winH: 0.84,
      horizontalBands: true,
      seedOffset: 19,
    });
    const stwGlassEm = makeFacadeTexture({
      lit: "#ffe7b0",
      cols: 8,
      rows: 22,
      winW: 0.86,
      winH: 0.84,
      isEmissive: true,
      seedOffset: 19,
    });
    const stwGlassPbr = makeFacadePbrMap({
      cols: 8,
      rows: 22,
      winW: 0.86,
      winH: 0.84,
      matRough: 0.28,
      matMetal: 0.72,
      winRough: 0.09,
      winMetal: 0.62,
    });

    const stwBronzeMat = createPatinaMetalMaterial({
      color: 0xb98a52,
      roughness: 0.26,
      metalness: 0.82,
      patina: 0.06,
      patinaColor: 0x6c7c66,
      envMapIntensity: 1.38,
      seed: 19.1,
    });
    const stwTerraMat = createWeatheredStoneMaterial({
      color: 0xefe5d4,
      map: decoTex,
      emissive: 0xffdfa0,
      emissiveMap: decoEm,
      roughness: 0.74,
      metalness: 0.08,
      weathering: 0.48,
      envMapIntensity: 0.62,
      metricTile: [16, 36],
      roofMat: stwBronzeMat,
      nightEmissives,
      baseIntensity: 0.95,
      seed: 19.2,
    });

    const stwGlassMat = createImperfectGlassMaterial({
      color: 0xd0e6f5,
      map: stwGlassTex,
      roughnessMap: stwGlassPbr,
      metalnessMap: stwGlassPbr,
      emissive: 0xffe9b5,
      emissiveMap: stwGlassEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.70,
      paneW: 18 / 8,
      paneH: 48 / 22,
      rollerWave: 1.12,
      iridescence: 0.40,
      metricTile: [18, 48],
      roofMat: stwBronzeMat,
      nightEmissives,
      baseIntensity: 1.25,
      seed: 19.3,
    });

    const stwCrownMat = createImperfectGlassMaterial({
      color: 0xf7e8ca,
      emissive: 0xffd482,
      roughness: 0.12,
      metalness: 0.48,
      envMapIntensity: 1.55,
      paneW: 2.2,
      paneH: 3.4,
      rollerWave: 0.85,
      iridescence: 0.32,
      nightEmissives,
      dayBase: 0.18,
      baseIntensity: 2.35,
      seed: 19.4,
    });

    // 1. Historic 1925 Steinway Hall Landmark Limestone Base on South 57th St half (z = +5 -> +30.4m)
    addBox(stw, 29.6, 56.0, 26.0, -2.0, stwTerraMat, 0, 17.4);
    addBox(stw, 26.0, 20.0, 20.0, 54.0, stwTerraMat, 0, 15.0);
    addBox(stw, 30.6, 1.8, 27.0, 52.8, stwBronzeMat, 0, 17.4); // Classical cornice belt
    addFoundationApron(stw, 29.6, 26.0, 0, 17.4);
    addFoundationApron(stw, 18.2, 35.6, 0, -12.4);

    // Historic 57th St Steinway Hall Bronze Portal & 58th St Residential Porte-Cochère Portal
    addGrandRevolvingPortal(stw, 0, 30.4, 0, 12.6, 9.4, {
      frameMat: stwBronzeMat,
      frameTint: 0x5c4324,
      accentMat: stwBronzeMat,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xefe5d4,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.0,
    });
    addGrandRevolvingPortal(stw, 0, -30.2, Math.PI, 10.6, 8.2, {
      frameMat: stwBronzeMat,
      surroundMat: stwBronzeMat,
      surroundTint: 0x4b3822,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.6,
      canopyY: 3.85,
    });

    // 2. Ultra-Slender 1:24 Feathered Cascading Tower Shaft (flush North face @ z = -30.2m, 18.2m E-W wide!)
    // Steps gracefully northward on its South face across 14 feathered tiers -> razor-thin 5.4m blade at crown!
    const northEdgeZ = -30.2;
    const wTower = 18.2;
    const featherTiers = [
      // [yBot, yTop, depthNS]
      [-2.0,  72.0, 35.6],
      [72.0, 118.0, 32.2],
      [118.0, 160.0, 29.0],
      [160.0, 198.0, 26.0],
      [198.0, 232.0, 23.2],
      [232.0, 262.0, 20.5],
      [262.0, 288.0, 18.0],
      [288.0, 312.0, 15.6],
      [312.0, 334.0, 13.4],
      [334.0, 354.0, 11.4],
      [354.0, 372.0,  9.6],
      [372.0, 388.0,  8.0],
      [388.0, 404.0,  6.8],
      [404.0, 419.0,  5.8],
    ];
    for (const [yb, yt, dNS] of featherTiers) {
      const cz = northEdgeZ + dNS * 0.5;
      // Pure crystal-mirror N/S glass core
      addBox(stw, wTower - 1.0, yt - yb, dNS, yb, stwGlassMat, 0, cz);
      // Signature fluted ivory-terracotta & bronze shear flanks on East (+X) and West (-X) walls!
      addBox(stw, 1.35, yt - yb, dNS + 0.25, yb, stwTerraMat, -wTower * 0.5 + 0.25, cz);
      addBox(stw, 1.35, yt - yb, dNS + 0.25, yb, stwTerraMat, wTower * 0.5 - 0.25, cz);
      // Crisp projecting burnished-bronze feathered setback coping cap at the top of every step!
      addBox(stw, wTower + 0.7, 1.15, dNS + 0.6, yt - 0.5, stwBronzeMat, 0, cz);
    }

    // Rhythmic vertical burnished-bronze feathered ribs framing East & West walls and N/S mullions
    for (const side of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const zRib = northEdgeZ + 1.8 + k * 4.6;
        // Rib stops precisely at the feathered tier height covering zRib!
        let ribTop = 419.0;
        for (const [, yt, dNS] of featherTiers) {
          if (northEdgeZ + dNS >= zRib + 0.3) ribTop = yt;
        }
        addBox(stw, 0.55, ribTop, 0.85, 0, stwBronzeMat, side * (wTower * 0.5 + 0.45), zRib);
      }
    }
    // Fine vertical bronze mullions along the sweeping North Central Park glass wall
    for (const mx of [-6.0, -2.0, 2.0, 6.0]) {
      addBox(stw, 0.35, 419.0, 0.55, 0, stwBronzeMat, mx, northEdgeZ - 0.15);
    }

    // 3. Razor-Thin Illuminated Champagne-Bronze & Glass Crown reaching EXACT 435.3m!
    const crownCz = northEdgeZ + 2.7;
    addBox(stw, wTower - 0.8, 15.8, 5.2, 419.0, stwCrownMat, 0, crownCz);
    // Flanking tapered bronze crown fins + knife-edge coping reaching exact 435.3m
    addBox(stw, 1.1, 16.3, 5.6, 419.0, stwBronzeMat, -wTower * 0.5 + 0.2, crownCz);
    addBox(stw, 1.1, 16.3, 5.6, 419.0, stwBronzeMat, wTower * 0.5 - 0.2, crownCz);
    for (const mx of [-6.0, -2.0, 2.0, 6.0]) {
      addBox(stw, 0.38, 16.3, 5.8, 419.0, stwBronzeMat, mx, crownCz);
    }
    addBox(stw, wTower + 0.5, 0.8, 5.8, 434.5, stwBronzeMat, 0, crownCz); // Exact 435.3m!
  }

  // =========================================================================
  // 20. 30 HUDSON YARDS + "THE EDGE" SKY DECK (Exact 387.1m + 24m Cantilever @ 345m!)
  // =========================================================================
  {
    const hy30 = placeAt(40.753547, -74.000927, GRID_ROT);
    hy30.name = "Hudson_Yards_30";
    hy30.userData = { heroBin: 1088961, heroName: "30 Hudson Yards" };

    // 3 crisp supertall materials -> 3 DC total!
    const hy30Tex = makeFacadeTexture({
      bg: "#3b5670",
      win: "#284c70",
      winDeep: "#162d47",
      mullion: "#7a92aa",
      sill: "#8ca4bc",
      cols: 12,
      rows: 20,
      winW: 0.84,
      winH: 0.78,
      verticalRibs: true,
      ribWidth: 0.10,
      horizontalBands: true,
      seedOffset: 20,
    });
    const hy30Em = makeFacadeTexture({
      lit: "#e8f2ff",
      cols: 12,
      rows: 20,
      winW: 0.84,
      winH: 0.78,
      isEmissive: true,
      seedOffset: 20,
    });
    const hy30Pbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.84,
      winH: 0.78,
      matRough: 0.26,
      matMetal: 0.80,
      winRough: 0.08,
      winMetal: 0.65,
    });

    const hy30SteelMat = createPatinaMetalMaterial({
      color: 0xa4b0be,
      roughness: 0.24,
      metalness: 0.80,
      patina: 0.0,
      envMapIntensity: 1.38,
      seed: 20.1,
    });
    const hy30GlassMat = createImperfectGlassMaterial({
      color: 0xb2d0e8,
      map: hy30Tex,
      roughnessMap: hy30Pbr,
      metalnessMap: hy30Pbr,
      emissive: 0xdcf0ff,
      emissiveMap: hy30Em,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.75,
      paneW: 24 / 12,
      paneH: 52 / 20,
      rollerWave: 1.20,
      iridescence: 0.46,
      metricTile: [24, 52],
      roofMat: hy30SteelMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 20.2,
    });

    const hy30EdgeMat = createImperfectGlassMaterial({
      color: 0xd8f0ff,
      emissive: 0xffe6aa,
      roughness: 0.07,
      metalness: 0.56,
      envMapIntensity: 1.68,
      paneW: 2.0,
      paneH: 2.9,
      rollerWave: 0.85,
      iridescence: 0.40,
      nightEmissives,
      dayBase: 0.16,
      baseIntensity: 2.10,
      seed: 20.3,
    });

    // 1. The Shops & Restaurants at Hudson Yards SW Podium (fills SW half of BIN 1088961 cleanly!)
    addBox(hy30, 102.0, 48.0, 96.0, -5.0, hy30GlassMat, 2.0, 28.0);
    addBox(hy30, 88.0, 22.0, 74.0, 43.0, hy30GlassMat, 6.0, 24.0);
    addFoundationApron(hy30, 102.0, 96.0, 2.0, 28.0);
    addParapetRim(hy30, 102.6, 96.6, 42.6, 1.8, 1.4, hy30SteelMat, 2.0, 28.0);
    addParapetRim(hy30, 88.6, 74.6, 64.6, 1.8, 1.2, hy30SteelMat, 6.0, 24.0);
    // Crisp structural steel arcade fins along the Vessel-facing West mall facade (-X)
    for (let pz = -14; pz <= 72; pz += 10.5) {
      const fBot = pz > 18 && pz < 38 ? 11.0 : 0;
      addBox(hy30, 1.6, 44.0 - fBot, 1.1, fBot, hy30SteelMat, -49.2, pz);
    }

    // 2. 30 Hudson Yards Main Angled Chamfered Dark-Blue Glass Supertall Core (NE half: ctr ~(x=12, z=-52)!)
    // Custom watertight angled & chamfered prism leaning dramatically East/North toward its sloped diagonal crown!
    const tCx = 14.0;
    const tCz = -51.0;
    // Lower structural podium base bridging 10th Ave & 33rd St (-5m -> 46m)
    addBox(hy30, 80.0, 51.0, 58.0, -5.0, hy30GlassMat, tCx, tCz);
    addFoundationApron(hy30, 80.0, 58.0, tCx, tCz);
    addBox(hy30, 81.4, 2.4, 59.4, 44.6, hy30SteelMat, tCx, tCz);

    // 33rd St North, 10th Ave East & Hudson Yards Plaza West Grand Double-Height Glass Portals
    addGrandRevolvingPortal(hy30, tCx, -80.0, Math.PI, 16.0, 11.0, {
      frameMat: hy30SteelMat,
      surroundMat: hy30SteelMat,
      surroundTint: 0x3a434e,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.2,
    });
    addGrandRevolvingPortal(hy30, 54.0, tCz, Math.PI * 0.5, 15.0, 10.4, {
      frameMat: hy30SteelMat,
      surroundMat: hy30SteelMat,
      surroundTint: 0x3a434e,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(hy30, -49.0, 28.0, -Math.PI * 0.5, 16.0, 10.4, {
      frameMat: hy30SteelMat,
      surroundMat: hy30SteelMat,
      surroundTint: 0x3a434e,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.4,
      canopyY: 4.1,
    });

    // Build custom chamfered angled glass prism shaft (46m -> sloped diagonal parapet 354m..387.1m EXACT!)
    // 6-sided chamfered hexagonal plan (chamfered NW & SE corners) leaning slightly eastward as it rises!
    function buildHY30Shaft(yBot, yTopWest, yTopEast, leanX, leanZ) {
      // Base 6-corner CCW footprint in (x, z) around (tCx, tCz) (note: in XZ looking from +Y, CCW = +X -> -Z -> -X -> +Z!)
      const rawBot = [
        [-34,  25], // 0: SW
        [ 22,  25], // 1: S-chamfer start
        [ 36,  11], // 2: SE chamfer corner
        [ 36, -26], // 3: NE
        [-22, -26], // 4: N-chamfer start
        [-34, -14], // 5: NW chamfer corner
      ];
      const B = rawBot.map(([px, pz]) => new THREE.Vector3(tCx + px, yBot, tCz + pz));
      const T = rawBot.map(([px, pz]) => {
        const u = (px + 34) / 70.0; // 0 at West -> 1 at East
        const yt = yTopWest + u * (yTopEast - yTopWest);
        return new THREE.Vector3(tCx + px * 0.90 + leanX, yt, tCz + pz * 0.92 + leanZ);
      });

      const pos = [];
      const pushTri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      const n = B.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushTri(B[i], B[j], T[j]);
        pushTri(B[i], T[j], T[i]);
      }
      // Sloped diagonal roof cap (fan from T[0], upward normal -> auto-routed to hy30SteelMat!)
      for (let i = 1; i < n - 1; i++) {
        pushTri(T[0], T[i], T[i + 1]);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, hy30GlassMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      hy30.add(mesh);

      // Bold silver-steel structural arris corner ribs + crisp sloped diagonal roof parapet crown!
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        addRibStrut(hy30, B[i], T[i], 1.25, 1.25, hy30SteelMat, false);
        addRibStrut(hy30, T[i], T[j], 1.85, 1.85, hy30SteelMat, true);
        // Illuminated diagonal crown accent strip tucked just inside the dramatic sloped parapet!
        const pA = T[i].clone().add(new THREE.Vector3(0, -1.8, 0));
        const pB = T[j].clone().add(new THREE.Vector3(0, -1.8, 0));
        addRibStrut(hy30, pA, pB, 0.85, 0.85, hy30EdgeMat, false);
      }
      return { B, T };
    }
    buildHY30Shaft(46.0, 353.0, 385.88, 7.5, -2.5); // Crown parapet top reaches EXACT 387.1m!

    // Recessed horizontal steel mechanical louver bands & diagonal X-braced transfer belts
    for (const [my, sx, sz] of [[146, 67, 49], [254, 64, 47]]) {
      const f = (my - 46) / 320;
      addBox(hy30, sx, 6.2, sz, my, hy30SteelMat, tCx + 7.5 * f, tCz - 2.5 * f);
    }

    // 3. ICONIC "THE EDGE" TRIANGULAR CANTILEVERED GLASS SKY DECK (y = 345.0m, jutting 24.5m out!)
    // Anchored firmly into the South/Southeast tower face (~z = -28) and thrusting dramatically 24.5m SE (+X/+Z)!
    const edgeY = 345.0;
    const fE = (edgeY - 46) / 320;
    const rootX = tCx + 7.5 * fE;
    const rootZ = tCz - 2.5 * fE;

    // 3 vertices of the sharp triangular Sky Deck (anchor-west, anchor-east, dramatic cantilevered apex!)
    const eW = new THREE.Vector3(rootX - 18.0, edgeY, rootZ + 18.5);
    const eE = new THREE.Vector3(rootX + 27.0, edgeY, rootZ + 8.0);
    const eTip = new THREE.Vector3(rootX + 18.5, edgeY, rootZ + 43.5); // Juts 24.5m+ out into thin air!
    // Tapered sculptural steel underside keel anchoring deep into the shaft 13m below the deck!
    const eKeelW = new THREE.Vector3(rootX - 16.0, edgeY - 12.5, rootZ + 16.0);
    const eKeelE = new THREE.Vector3(rootX + 25.0, edgeY - 12.5, rootZ + 6.5);
    const eTipBot = new THREE.Vector3(rootX + 18.5, edgeY - 1.4, rootZ + 43.5);

    const edgeHullPos = [];
    const pushEdgeTri = (a, b, c) => edgeHullPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    // Top triangular viewing terrace deck (upward normal)
    pushEdgeTri(eW, eTip, eE);
    // Dramatic slanted structural steel cantilevered soffit underside wedge!
    pushEdgeTri(eW, eKeelW, eTipBot);
    pushEdgeTri(eW, eTipBot, eTip);
    pushEdgeTri(eE, eTip, eTipBot);
    pushEdgeTri(eE, eTipBot, eKeelE);
    pushEdgeTri(eKeelW, eKeelE, eTipBot);

    const edgeHullGeo = new THREE.BufferGeometry();
    edgeHullGeo.setAttribute("position", new THREE.Float32BufferAttribute(edgeHullPos, 3));
    edgeHullGeo.computeVertexNormals();
    const edgeHullMesh = new THREE.Mesh(edgeHullGeo, hy30SteelMat);
    edgeHullMesh.castShadow = true;
    edgeHullMesh.receiveShadow = true;
    hy30.add(edgeHullMesh);

    // Outward-leaning frameless crystal-glass viewing parapet walls (2.8m tall, leaning 10° outward!)
    const wallH = 2.9;
    const outW = new THREE.Vector3(-0.7, wallH, 0.5);
    const outE = new THREE.Vector3(0.7, wallH, 0.4);
    const outTip = new THREE.Vector3(0.35, wallH, 0.85);
    const eWTop = eW.clone().add(outW);
    const eETop = eE.clone().add(outE);
    const eTipTop = eTip.clone().add(outTip);

    const glassWallPos = [];
    const pushGlassQuad = (a, b, c, d) => {
      glassWallPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      glassWallPos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      // Double-sided crisp crystal reflection from both inside & below!
      glassWallPos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
      glassWallPos.push(a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
    };
    pushGlassQuad(eW, eTip, eTipTop, eWTop);
    pushGlassQuad(eTip, eE, eETop, eTipTop);
    // Iconic triangular glass floor lookout window inset into The Edge deck!
    const fCenter = new THREE.Vector3(
      (eW.x + eE.x + eTip.x) / 3,
      edgeY + 0.12,
      (eW.z + eE.z + eTip.z) / 3 + 2.5
    );
    const gA = fCenter.clone().lerp(eW, 0.36); gA.y = edgeY + 0.14;
    const gB = fCenter.clone().lerp(eTip, 0.42); gB.y = edgeY + 0.14;
    const gC = fCenter.clone().lerp(eE, 0.36); gC.y = edgeY + 0.14;
    glassWallPos.push(gA.x, gA.y, gA.z, gB.x, gB.y, gB.z, gC.x, gC.y, gC.z);

    const edgeGlassGeo = new THREE.BufferGeometry();
    edgeGlassGeo.setAttribute("position", new THREE.Float32BufferAttribute(glassWallPos, 3));
    edgeGlassGeo.computeVertexNormals();
    hy30.add(new THREE.Mesh(edgeGlassGeo, hy30EdgeMat));

    // Glowing perimeter fascia trim & outdoor stepped seating terrace inside The Edge!
    addRibStrut(hy30, eW, eTip, 0.65, 0.65, hy30EdgeMat, false);
    addRibStrut(hy30, eTip, eE, 0.65, 0.65, hy30EdgeMat, false);
    addBox(hy30, 14.0, 2.2, 8.0, edgeY, hy30SteelMat, rootX + 4.0, rootZ + 16.0);
  }

  // =========================================================================
  // 21. BANK OF AMERICA TOWER / ONE BRYANT PARK (Exact 365.8m Crystalline Faceted Prism!)
  // =========================================================================
  {
    const bofa = placeAt(40.755566, -73.984711, GRID_ROT);
    bofa.name = "Bank_of_America_Tower";
    bofa.userData = { heroBin: 1087268, heroName: "Bank of America Tower" };

    // 3 crisp crystalline materials -> 3 DC total!
    const bofaTex = makeFacadeTexture({
      bg: "#cde2f2",
      win: "#6fa8d1",
      winDeep: "#3f749c",
      mullion: "#e6f2fa",
      sill: "#eef6fc",
      cols: 12,
      rows: 20,
      winW: 0.85,
      winH: 0.80,
      verticalRibs: true,
      ribWidth: 0.10,
      horizontalBands: true,
      seedOffset: 21,
    });
    const bofaEm = makeFacadeTexture({
      lit: "#e2f4ff",
      cols: 12,
      rows: 20,
      winW: 0.85,
      winH: 0.80,
      isEmissive: true,
      seedOffset: 21,
    });
    const bofaPbr = makeFacadePbrMap({
      cols: 12,
      rows: 20,
      winW: 0.85,
      winH: 0.80,
      matRough: 0.22,
      matMetal: 0.74,
      winRough: 0.08,
      winMetal: 0.62,
    });

    const bofaSteelMat = createPatinaMetalMaterial({
      color: 0xeef4fa,
      roughness: 0.20,
      metalness: 0.82,
      patina: 0.0,
      envMapIntensity: 1.40,
      seed: 21.1,
    });
    const bofaGlassMat = createImperfectGlassMaterial({
      color: 0xd0eafc,
      map: bofaTex,
      roughnessMap: bofaPbr,
      metalnessMap: bofaPbr,
      emissive: 0xd2f0ff,
      emissiveMap: bofaEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.75,
      paneW: 22 / 12,
      paneH: 50 / 20,
      rollerWave: 1.20,
      iridescence: 0.46,
      metricTile: [22, 50],
      roofMat: bofaSteelMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 21.2,
    });

    const bofaLanternMat = createImperfectGlassMaterial({
      color: 0xe4f5ff,
      emissive: 0xa6e4ff,
      roughness: 0.09,
      metalness: 0.46,
      envMapIntensity: 1.62,
      paneW: 2.0,
      paneH: 3.2,
      rollerWave: 0.90,
      iridescence: 0.42,
      nightEmissives,
      dayBase: 0.18,
      baseIntensity: 2.25,
      seed: 21.3,
    });

    // Helper: watertight crystalline faceted prism from a bottom polygon -> top polygon (CCW in XZ!)
    function addCrystalPrism(botPts, topPts, mat, edgeMat = bofaSteelMat, includeCap = true) {
      const pos = [];
      const pushTri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      const n = botPts.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushTri(botPts[i], botPts[j], topPts[j]);
        pushTri(botPts[i], topPts[j], topPts[i]);
      }
      if (includeCap) {
        for (let i = 1; i < n - 1; i++) {
          pushTri(topPts[0], topPts[i], topPts[i + 1]);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      bofa.add(m);

      if (edgeMat) {
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          addRibStrut(bofa, botPts[i], topPts[i], 0.85, 0.85, edgeMat, false);
          addRibStrut(bofa, topPts[i], topPts[j], 0.95, 0.95, edgeMat, false);
        }
      }
    }

    // 1. West Angular Faceted Podium & Urban Garden Room along 42nd/43rd St (X = -63..+8, -2m -> 46m)
    addBox(bofa, 66.0, 46.0, 58.0, -2.0, bofaGlassMat, -28.0, 0.0);
    addParapetRim(bofa, 66.6, 58.6, 43.8, 1.6, 1.2, bofaSteelMat, -28.0, 0.0);
    // Dramatic diagonal crystalline skylight wedge crowning the west podium
    addCrystalPrism(
      [
        new THREE.Vector3(-60, 44, 27),
        new THREE.Vector3(-4, 44, 27),
        new THREE.Vector3(-4, 44, -27),
        new THREE.Vector3(-60, 44, -27),
      ],
      [
        new THREE.Vector3(-56, 52, 22),
        new THREE.Vector3(-4, 62, 24),
        new THREE.Vector3(-4, 58, -24),
        new THREE.Vector3(-56, 49, -22),
      ],
      bofaGlassMat
    );

    // 2. Main Soaring Crystalline Ice-Blue Faceted Prism Tower on East 6th Ave Half (ctr x = +28m!)
    const cx = 28.0;
    // Lower faceted hexagonal crystal base (-2m -> 118m)
    const p0 = [
      new THREE.Vector3(cx - 35, -2,  29),
      new THREE.Vector3(cx + 26, -2,  29),
      new THREE.Vector3(cx + 36, -2,  12),
      new THREE.Vector3(cx + 36, -2, -29),
      new THREE.Vector3(cx - 24, -2, -29),
      new THREE.Vector3(cx - 35, -2, -14),
    ];
    const p1 = [
      new THREE.Vector3(cx - 31, 118,  27),
      new THREE.Vector3(cx + 21, 118,  27),
      new THREE.Vector3(cx + 33, 118,   8),
      new THREE.Vector3(cx + 33, 118, -26),
      new THREE.Vector3(cx - 20, 118, -26),
      new THREE.Vector3(cx - 31, 118, -11),
    ];
    // Dramatic mid-shaft diagonal crystal slice (118m -> 228m)
    const p2 = [
      new THREE.Vector3(cx - 25, 222,  22),
      new THREE.Vector3(cx + 15, 214,  23),
      new THREE.Vector3(cx + 28, 226,   2),
      new THREE.Vector3(cx + 27, 232, -23),
      new THREE.Vector3(cx - 14, 228, -23),
      new THREE.Vector3(cx - 26, 225,  -7),
    ];
    // Upper tapered crystalline facets slicing asymmetrically toward the mechanical lantern crown (228m -> 276m)
    const p3 = [
      new THREE.Vector3(cx - 19, 272,  16),
      new THREE.Vector3(cx + 10, 260,  18),
      new THREE.Vector3(cx + 22, 268,  -2),
      new THREE.Vector3(cx + 20, 278, -20),
      new THREE.Vector3(cx -  8, 282, -20),
      new THREE.Vector3(cx - 20, 276,  -3),
    ];
    addCrystalPrism(p0, p1, bofaGlassMat, bofaSteelMat, false);
    addCrystalPrism(p1, p2, bofaGlassMat, bofaSteelMat, false);
    addCrystalPrism(p2, p3, bofaGlassMat, bofaSteelMat, true);

    // Sculptural diagonal cross-facet steel seams emphasizing One Bryant Park's origami crystal folds!
    addRibStrut(bofa, p0[1], p1[2], 0.9, 0.9, bofaSteelMat, false);
    addRibStrut(bofa, p1[2], p2[3], 0.9, 0.9, bofaSteelMat, false);
    addRibStrut(bofa, p0[5], p1[0], 0.9, 0.9, bofaSteelMat, false);
    addRibStrut(bofa, p1[4], p2[5], 0.9, 0.9, bofaSteelMat, false);

    // 3. Translucent Glowing Rooftop Mechanical Lantern Shards (260m -> 296m)!
    addCrystalPrism(
      [
        new THREE.Vector3(cx - 18, 270,  14),
        new THREE.Vector3(cx +  8, 260,  15),
        new THREE.Vector3(cx + 16, 266,  -2),
        new THREE.Vector3(cx + 14, 274, -18),
        new THREE.Vector3(cx -  7, 278, -18),
        new THREE.Vector3(cx - 18, 272,  -2),
      ],
      [
        new THREE.Vector3(cx - 14, 294,   6),
        new THREE.Vector3(cx +  4, 278,   9),
        new THREE.Vector3(cx + 11, 282,  -4),
        new THREE.Vector3(cx +  9, 288, -15),
        new THREE.Vector3(cx -  4, 296, -14),
        new THREE.Vector3(cx - 14, 292,  -3),
      ],
      bofaLanternMat,
      bofaSteelMat,
      true
    );

    // 4. Iconic Tall Offset White Architectural Spire reaching EXACT 365.8m!
    const spX = cx - 7.5;
    const spZ = -4.0;
    const spireShroud = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 5.2, 22.0, 6), bofaLanternMat);
    spireShroud.position.set(spX, 299.0, spZ);
    bofa.add(spireShroud);
    const spireMast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 1.85, 55.8, 12), bofaSteelMat);
    spireMast.position.set(spX, 310.0 + 27.9, spZ); // 310.0 + 55.8 = EXACT 365.8m!
    bofa.add(spireMast);
    // Glowing spire accent collars
    for (const cy of [314, 330, 348]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1 - (cy - 314) * 0.03, 0.25, 6, 14), bofaLanternMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(spX, cy, spZ);
      bofa.add(ring);
    }

    // Dark-granite foundation aprons (-2.40m..+0.05m) under West Podium & East Faceted Crystal Base
    addFoundationApron(bofa, 66.0, 58.0, -28.0, 0.0);
    const bofaHex = new THREE.Shape();
    bofaHex.moveTo(cx - 35, -29);
    bofaHex.lineTo(cx + 26, -29);
    bofaHex.lineTo(cx + 36, -12);
    bofaHex.lineTo(cx + 36, 29);
    bofaHex.lineTo(cx - 24, 29);
    bofaHex.lineTo(cx - 35, 14);
    bofaHex.closePath();
    addFoundationShapeApron(bofa, bofaHex, 0.22, 0, 0);

    // Sixth Ave East & 42nd St South Bryant Park Crystalline Glass & Steel Lobby Portals
    addGrandRevolvingPortal(bofa, cx + 36.0, -9.0, Math.PI * 0.5, 15.4, 10.8, {
      frameMat: bofaSteelMat,
      surroundMat: bofaSteelMat,
      surroundTint: 0x45505c,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.15,
    });
    addGrandRevolvingPortal(bofa, 18.0, 29.0, 0, 14.6, 10.4, {
      frameMat: bofaSteelMat,
      surroundMat: bofaSteelMat,
      surroundTint: 0x45505c,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.1,
    });
  }

  // =========================================================================
  // 22. HEARST TOWER (300 W 57th St — Exact 182.3m Art Deco Base + Foster Steel Diagrid!)
  // =========================================================================
  {
    const hearst = placeAt(40.766569, -73.983623, GRID_ROT);
    hearst.name = "Hearst_Tower";
    hearst.userData = { heroBin: 1025451, heroName: "Hearst Tower" };

    // 3 unmistakable architectural materials -> 3 DC total!
    const hearstTex = makeFacadeTexture({
      bg: "#98bad4",
      win: "#45749c",
      winDeep: "#254666",
      mullion: "#c8d9e8",
      sill: "#d4e3f0",
      cols: 10,
      rows: 18,
      winW: 0.84,
      winH: 0.80,
      horizontalBands: true,
      seedOffset: 22,
    });
    const hearstEm = makeFacadeTexture({
      lit: "#ffe8b4",
      cols: 10,
      rows: 18,
      winW: 0.84,
      winH: 0.80,
      isEmissive: true,
      seedOffset: 22,
    });
    const hearstPbr = makeFacadePbrMap({
      cols: 10,
      rows: 18,
      winW: 0.84,
      winH: 0.80,
      matRough: 0.26,
      matMetal: 0.78,
      winRough: 0.09,
      winMetal: 0.62,
    });

    const hearstSteelMat = createPatinaMetalMaterial({
      color: 0xdce4ee,
      roughness: 0.22,
      metalness: 0.84,
      patina: 0.0,
      envMapIntensity: 1.40,
      seed: 22.1,
    });
    const hearstBaseMat = createWeatheredStoneMaterial({
      color: 0xebe2d0,
      map: decoTex,
      emissive: 0xffe0a0,
      emissiveMap: decoEm,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.62,
      metricTile: [18, 34],
      roofMat: hearstSteelMat,
      nightEmissives,
      baseIntensity: 1.0,
      seed: 22.2,
    });

    const hearstGlassMat = createImperfectGlassMaterial({
      color: 0xc2def2,
      map: hearstTex,
      roughnessMap: hearstPbr,
      metalnessMap: hearstPbr,
      emissive: 0xffecc2,
      emissiveMap: hearstEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.72,
      paneW: 20 / 10,
      paneH: 44 / 18,
      rollerWave: 1.15,
      iridescence: 0.44,
      metricTile: [20, 44],
      roofMat: hearstSteelMat,
      nightEmissives,
      baseIntensity: 1.2,
      seed: 22.3,
    });

    // 1. Historic 1928 6-Story Cast-Limestone Art Deco Base (58.8m x 59.6m, -2m -> 26.5m)
    addBox(hearst, 58.6, 28.5, 59.4, -2.0, hearstBaseMat, 0, 0);
    addFoundationApron(hearst, 58.6, 59.4, 0, 0);
    // Bold fluted Art Deco pilasters & chamfered corner piers with classical Art Deco urn finials!
    for (let p = -24; p <= 24; p += 8) {
      const sBot = p === 0 ? 10.6 : 0;
      addBox(hearst, 1.8, 27.2 - sBot, 1.6, sBot, hearstBaseMat, p, 29.8);
      addBox(hearst, 1.8, 27.2, 1.6, 0, hearstBaseMat, p, -29.8);
      addBox(hearst, 1.6, 27.2 - sBot, 1.8, sBot, hearstBaseMat, 29.4, p);
      addBox(hearst, 1.6, 27.2, 1.8, 0, hearstBaseMat, -29.4, p);
    }
    // Eighth Ave East & 57th St South Historic Art Deco + Steel Atrium Entrances
    addGrandRevolvingPortal(hearst, 29.3, 0, Math.PI * 0.5, 13.6, 10.0, {
      frameMat: hearstSteelMat,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xebe2d0,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.05,
    });
    addGrandRevolvingPortal(hearst, 0, 29.7, 0, 13.6, 10.0, {
      frameMat: hearstSteelMat,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xebe2d0,
      style: "deco",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.05,
    });
    // Historic Art Deco cornice parapet & corner urn pylons
    addParapetRim(hearst, 59.6, 60.4, 26.2, 2.4, 1.8, hearstBaseMat, 0, 0);
    for (const sx of [-28.8, 28.8]) {
      for (const sz of [-29.2, 29.2]) {
        addBox(hearst, 4.4, 30.8, 4.4, 0, hearstBaseMat, sx, sz);
        const urn = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 2.8, 8), hearstSteelMat);
        urn.position.set(sx, 32.0, sz);
        hearst.add(urn);
      }
    }
    // Recessed transparent sky-lobby atrium reveal separating historic base from floating diagrid tower!
    addBox(hearst, 48.0, 5.2, 48.0, 26.5, hearstGlassMat, 0, 0);

    // 2. Norman Foster's Iconic Triangular Steel-Beam Diagrid Tower (31.5m -> 182.3m EXACT!)
    // 9 stacked 4-story diagrid bands (16.6m each) with unmistakable chamfered "bird's-mouth" corner indentations!
    const bands = 9;
    const yStart = 31.5;
    const bandH = (180.9 - yStart) / bands; // 16.6m per 4-story diamond module -> 180.9m + 1.4m crown rim = 182.3m!
    const halfW = 21.6; // 43.2m x 43.2m core
    const halfD = 21.6;
    const bayN = 3; // 3 bold triangular diagrid bays per facade
    const notch = 4.6; // Authentic deep chamfered corner bird's-mouth notch!

    // Helper: chamfered octagonal ring vertices at elevation y (alternating notched vs square-chamfer corners!)
    function getHearstRingPts(y, isNotched) {
      const c = isNotched ? notch : 1.2;
      return [
        new THREE.Vector3(-halfW + c, y,  halfD),
        new THREE.Vector3( halfW - c, y,  halfD),
        new THREE.Vector3( halfW,     y,  halfD - c),
        new THREE.Vector3( halfW,     y, -halfD + c),
        new THREE.Vector3( halfW - c, y, -halfD),
        new THREE.Vector3(-halfW + c, y, -halfD),
        new THREE.Vector3(-halfW,     y, -halfD + c),
        new THREE.Vector3(-halfW,     y,  halfD - c),
      ];
    }

    for (let b = 0; b < bands; b++) {
      const y0 = yStart + b * bandH;
      const y1 = y0 + bandH;
      const notchedBot = b % 2 === 1;
      const notchedTop = (b + 1) % 2 === 1;

      // Watertight faceted glass curtain wall skin matching the alternating chamfered corner notches!
      const rBot = getHearstRingPts(y0, notchedBot);
      const rTop = getHearstRingPts(y1, notchedTop);
      const pos = [];
      const pushTri = (pA, pB, pC) => pos.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z, pC.x, pC.y, pC.z);
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        pushTri(rBot[i], rBot[j], rTop[j]);
        pushTri(rBot[i], rTop[j], rTop[i]);
      }
      if (b === bands - 1) {
        // Flat top roof cap (upward normal -> routed to hearstSteelMat!)
        for (let i = 1; i < 7; i++) pushTri(rTop[0], rTop[i], rTop[i + 1]);
      }
      const bandGeo = new THREE.BufferGeometry();
      bandGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      bandGeo.computeVertexNormals();
      const bandMesh = new THREE.Mesh(bandGeo, hearstGlassMat);
      bandMesh.castShadow = true;
      bandMesh.receiveShadow = true;
      hearst.add(bandMesh);

      // Bold horizontal stainless-steel diagrid ring belt at every 4-story node level
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        addRibStrut(hearst, rBot[i], rBot[j], 0.95, 0.95, hearstSteelMat, false);
        if (b === bands - 1) {
          addRibStrut(hearst, rTop[i], rTop[j], 1.25, 1.25, hearstSteelMat, true);
        }
        // Corner bird's-mouth diagonal framing struts
        if (i % 2 === 1) {
          addRibStrut(hearst, rBot[i], rTop[i], 1.0, 1.0, hearstSteelMat, false);
          addRibStrut(hearst, rBot[j], rTop[j], 1.0, 1.0, hearstSteelMat, false);
        }
      }

      // TRUE 3D TRIANGULAR STEEL-BEAM DIAGRID EXOSKELETON across all 4 facades!
      const faces = [
        [rBot[0], rBot[1], rTop[0], rTop[1]], // South (+Z)
        [rBot[2], rBot[3], rTop[2], rTop[3]], // East (+X)
        [rBot[4], rBot[5], rTop[4], rTop[5]], // North (-Z)
        [rBot[6], rBot[7], rTop[6], rTop[7]], // West (-X)
      ];
      for (const [bL, bR, tL, tR] of faces) {
        const shift = b % 2 === 0;
        for (let k = 0; k < bayN; k++) {
          const u0 = k / bayN;
          const u1 = (k + 1) / bayN;
          const uMid = (u0 + u1) * 0.5;
          if (shift) {
            // Upward-pointing triangle: base (u0..u1) at y0 -> apex uMid at y1
            const pBL = new THREE.Vector3().lerpVectors(bL, bR, u0);
            const pBR = new THREE.Vector3().lerpVectors(bL, bR, u1);
            const pTM = new THREE.Vector3().lerpVectors(tL, tR, uMid);
            addRibStrut(hearst, pBL, pTM, 0.95, 0.95, hearstSteelMat, true);
            addRibStrut(hearst, pBR, pTM, 0.95, 0.95, hearstSteelMat, true);
          } else {
            // Downward-pointing triangle completing full diamonds: apex uMid at y0 -> (u0..u1) at y1
            const pBM = new THREE.Vector3().lerpVectors(bL, bR, uMid);
            const pTL = new THREE.Vector3().lerpVectors(tL, tR, u0);
            const pTR = new THREE.Vector3().lerpVectors(tL, tR, u1);
            addRibStrut(hearst, pBM, pTL, 0.95, 0.95, hearstSteelMat, true);
            addRibStrut(hearst, pBM, pTR, 0.95, 0.95, hearstSteelMat, true);
          }
        }
      }
    }
    // Crisp stainless-steel rooftop crown parapet rim reaching EXACT 182.3m!
    addParapetRim(hearst, halfW * 2 - 2.2, halfD * 2 - 2.2, 180.9, 1.4, 1.1, hearstSteelMat, 0, 0);
  }

  // =========================================================================
  // 23. METLIFE BUILDING / 200 PARK AVE (Exact 246.3m Octagonal Slab North of GCT!)
  // =========================================================================
  {
    const metl = placeAt(40.753514, -73.976658, GRID_ROT);
    metl.name = "MetLife_Building";
    metl.userData = { heroBin: 1085630, heroName: "MetLife Building" };

    // 3 classic mid-century precast concrete + dark glass + illuminated MetLife crown materials -> 3 DC!
    const metlTex = makeFacadeTexture({
      bg: "#d8d1c4",
      win: "#28384a",
      winDeep: "#182433",
      mullion: "#e3ddd1",
      sill: "#ebe6dc",
      cols: 12,
      rows: 16,
      winW: 0.62,
      winH: 0.64,
      verticalRibs: true,
      ribWidth: 0.16,
      horizontalBands: true,
      seedOffset: 23,
    });
    const metlEm = makeFacadeTexture({
      lit: "#ffe9b8",
      cols: 12,
      rows: 16,
      winW: 0.62,
      winH: 0.64,
      isEmissive: true,
      seedOffset: 23,
    });
    const metlPbr = makeFacadePbrMap({
      cols: 12,
      rows: 16,
      winW: 0.62,
      winH: 0.64,
      matRough: 0.78,
      matMetal: 0.06,
      winRough: 0.12,
      winMetal: 0.56,
    });

    const metlStoneMat = createWeatheredStoneMaterial({
      color: 0xded8cc,
      roughness: 0.78,
      metalness: 0.06,
      weathering: 0.58,
      seed: 23.1,
    });
    const metlFacadeMat = createImperfectGlassMaterial({
      color: 0xffffff,
      map: metlTex,
      roughnessMap: metlPbr,
      metalnessMap: metlPbr,
      emissive: 0xffe9b5,
      emissiveMap: metlEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.54,
      paneW: 22 / 12,
      paneH: 46 / 16,
      rollerWave: 0.95,
      iridescence: 0.30,
      metricTile: [22, 46],
      roofMat: metlStoneMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 23.2,
    });

    const metlCrownMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      emissive: new THREE.Color(0x98d4ff),
      emissiveIntensity: 0.22,
      roughness: 0.22,
      metalness: 0.24,
      envMapIntensity: 1.15,
    });
    nightEmissives.push({ mat: metlCrownMat, dayBase: 0.22, baseIntensity: 2.2 });

    // 1. Broad 9-Story Mid-Century Precast Podium Straddling Park Ave (-2m -> 38m, clean of GCT!)
    addBox(metl, 89.0, 40.0, 94.0, -2.0, metlFacadeMat, 0, -7.0);
    addBox(metl, 77.0, 40.0, 18.0, -2.0, metlFacadeMat, -0.5, 46.5); // Recessed South Park Ave viaduct saddle
    addFoundationApron(metl, 89.0, 94.0, 0, -7.0);
    addFoundationApron(metl, 77.0, 18.0, -0.5, 46.5);
    addParapetRim(metl, 89.6, 94.6, 37.8, 1.8, 1.4, metlStoneMat, 0, -7.0);
    // Crisp stone perimeter podium colonnade pilasters
    for (let px = -40; px <= 40; px += 8) {
      const nBot = Math.abs(px) <= 8 ? 10.8 : 0;
      addBox(metl, 1.3, 38.5 - nBot, 1.4, nBot, metlStoneMat, px, -54.2);
    }
    // 45th St / Park Ave North, Lexington Ave East & Vanderbilt Ave West Mid-Century Lobby Portals
    addGrandRevolvingPortal(metl, 0, -54.0, Math.PI, 18.0, 10.4, {
      frameMat: metlStoneMat,
      frameTint: 0x454a52,
      surroundMat: metlStoneMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.5,
      canopyY: 4.15,
    });
    addGrandRevolvingPortal(metl, 44.5, -7.0, Math.PI * 0.5, 13.4, 9.2, {
      frameMat: metlStoneMat,
      frameTint: 0x454a52,
      surroundMat: metlStoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 3.95,
    });
    addGrandRevolvingPortal(metl, -44.5, -7.0, -Math.PI * 0.5, 13.4, 9.2, {
      frameMat: metlStoneMat,
      frameTint: 0x454a52,
      surroundMat: metlStoneMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 2.9,
      canopyY: 3.95,
    });

    // 2. ICONIC ELONGATED OCTAGONAL TOWER SLAB straddling Park Ave (38m -> 246.3m EXACT!)
    // Exact 8-sided Walter Gropius / Pietro Belluschi elongated octagon: broad chamfered N & S faces, flat E & W ends!
    function makeMetLifeOctagonShape(scale = 1.0) {
      const s = new THREE.Shape();
      // Shape (u = local X, v = local -Z): wide 78m E-W, 38m N-S, classic shallow 2-facet prow pointing N & S!
      const rx = 39.2 * scale;
      const rzEnd = 10.6 * scale;
      const rzPeak = 20.4 * scale;
      const rxFlat = 18.5 * scale;
      s.moveTo(-rxFlat, -rzPeak);
      s.lineTo( rxFlat, -rzPeak);
      s.lineTo( rx,     -rzEnd);
      s.lineTo( rx,      rzEnd);
      s.lineTo( rxFlat,  rzPeak);
      s.lineTo(-rxFlat,  rzPeak);
      s.lineTo(-rx,      rzEnd);
      s.lineTo(-rx,     -rzEnd);
      s.closePath();
      return s;
    }

    const octShape = makeMetLifeOctagonShape(1.0);
    const octInset = makeMetLifeOctagonShape(0.955);

    function addOctTier(yBot, yTop, shape, mat) {
      const g = new THREE.ExtrudeGeometry(shape, { depth: yTop - yBot, bevelEnabled: false });
      g.rotateX(-Math.PI * 0.5);
      const m = new THREE.Mesh(g, mat);
      m.position.set(0, yBot, -2.0);
      m.castShadow = true;
      m.receiveShadow = true;
      metl.add(m);
    }

    // 3 main stacked octagonal facade blocks separated by the two unmistakable recessed mechanical bands!
    addOctTier(38.0, 102.0, octShape, metlFacadeMat);
    addOctTier(102.0, 109.5, octInset, metlStoneMat); // 21st floor recessed mechanical louvers
    addOctTier(109.5, 174.0, octShape, metlFacadeMat);
    addOctTier(174.0, 181.5, octInset, metlStoneMat); // 41st floor recessed mechanical louvers
    addOctTier(181.5, 232.0, octShape, metlFacadeMat);

    // Sculpted vertical Mo-Sai precast-concrete pier fins defining the 8 octagonal arris edges!
    const octCorners = [
      [-18.5, 20.4], [18.5, 20.4], [39.2, 10.6], [39.2, -10.6],
      [18.5, -20.4], [-18.5, -20.4], [-39.2, -10.6], [-39.2, 10.6],
    ];
    for (const [cx, cz] of octCorners) {
      addBox(metl, 1.35, 208.0, 1.35, 38.0, metlStoneMat, cx, cz - 2.0);
    }

    // 3. Top Mechanical Crown & Iconic Illuminated MetLife Branding Band (232m -> 246.3m EXACT!)
    addOctTier(232.0, 246.3, octShape, metlStoneMat);
    // Bold luminous white-and-sky-blue MetLife crown sign frieze centered on North (-Z) & South (+Z) broad faces!
    addBox(metl, 34.0, 6.2, 1.1, 236.2, metlCrownMat, 0, 18.7);
    addBox(metl, 34.0, 6.2, 1.1, 236.2, metlCrownMat, 0, -22.7);
    // Subtle dark-framed recessed letter-block rhythm across the iconic crown sign
    for (let sx = -13.5; sx <= 13.5; sx += 4.5) {
      addBox(metl, 1.1, 4.4, 1.35, 237.1, metlStoneMat, sx, 18.7);
      addBox(metl, 1.1, 4.4, 1.35, 237.1, metlStoneMat, sx, -22.7);
    }
  }

  // =========================================================================
  // 24. MADISON SQUARE GARDEN (33rd St & 7th Ave — 128m Circular Ribbed Arena Drum!)
  // =========================================================================
  {
    const msg = placeAt(40.750456, -73.993314, GRID_ROT);
    msg.name = "Madison_Square_Garden";
    msg.userData = { heroBin: 1082908, heroName: "Madison Square Garden" };

    // 3 authentic architectural arena materials -> 3 DC total!
    const msgConcreteMat = createWeatheredStoneMaterial({
      color: 0xdad2c4,
      roughness: 0.80,
      metalness: 0.05,
      weathering: 0.64,
      seed: 24.1,
    });
    const msgRoofMat = createPatinaMetalMaterial({
      color: 0xc4ccd6,
      roughness: 0.46,
      metalness: 0.42,
      patina: 0.0,
      envMapIntensity: 0.92,
      seed: 24.2,
    });
    const msgGlowMat = createImperfectGlassMaterial({
      color: 0xaed0e8,
      emissive: 0xffbe62,
      roughness: 0.10,
      metalness: 0.52,
      envMapIntensity: 1.58,
      paneW: 2.4,
      paneH: 3.5,
      rollerWave: 0.85,
      iridescence: 0.30,
      nightEmissives,
      dayBase: 0.18,
      baseIntensity: 1.95,
      seed: 24.3,
    });

    // Exact drum center from DoITT polygon inspection: (-17.5, +1.0), radius = 60.0m (120m drum + 125m plinth cleanly inside block!)
    const dx = -17.5;
    const dz = 1.0;
    const R = 60.0;

    // 1. Penn Station / MSG Ground Plaza Ring Plinth & East 7th Ave Entrance Rotunda (-3.5m -> 11.0m)
    const plazaPlinth = new THREE.Mesh(new THREE.CylinderGeometry(R + 2.2, R + 2.8, 13.5, 48), msgConcreteMat);
    plazaPlinth.position.set(dx, 3.25, dz);
    plazaPlinth.castShadow = true;
    plazaPlinth.receiveShadow = true;
    msg.add(plazaPlinth);
    addFoundationCylApron(msg, R + 2.8, R + 2.8, 48, dx, dz);
    // East Penn Plaza Entrance Concourse Pavilion extending smoothly toward 7th Ave (clear of 2 Penn Plaza!)
    addBox(msg, 42.0, 16.5, 44.0, -3.5, msgConcreteMat, 51.0, 0.0);
    addFoundationApron(msg, 42.0, 44.0, 51.0, 0.0);
    addBox(msg, 38.0, 7.0, 45.2, 3.5, msgGlowMat, 51.0, 0.0); // Glowing 7th Ave Penn/MSG marquee glass hall!
    addParapetRim(msg, 42.6, 44.6, 12.8, 1.4, 1.2, msgConcreteMat, 51.0, 0.0);

    // Seventh Ave East Chase Square & Eighth Ave West Grand Arena Entrance Portals
    addGrandRevolvingPortal(msg, 72.0, 0.0, Math.PI * 0.5, 18.0, 9.6, {
      frameMat: msgRoofMat,
      surroundMat: msgConcreteMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.6,
      canopyY: 4.2,
    });
    addGrandRevolvingPortal(msg, dx - (R + 2.4), dz, -Math.PI * 0.5, 14.0, 8.6, {
      frameMat: msgRoofMat,
      surroundMat: msgConcreteMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.0,
    });

    // 2. Monumental Circular Ribbed Precast-Concrete Arena Drum (10m -> 46.0m EXACT!)
    // Glowing recessed mid-level concourse glass band wrapping the lower arena drum (10m -> 17m)
    const concourseRing = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.8, R - 0.8, 7.4, 48), msgGlowMat);
    concourseRing.position.set(dx, 13.5, dz);
    msg.add(concourseRing);

    // Upper solid cylindrical arena drum wall (17m -> 44.8m)
    const drumCore = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 27.8, 48), msgConcreteMat);
    drumCore.position.set(dx, 17.0 + 13.9, dz);
    drumCore.castShadow = true;
    drumCore.receiveShadow = true;
    msg.add(drumCore);

    // 48 Bold Projecting Vertical Precast-Concrete Structural Ribs wrapping 360° around the drum!
    const ribCount = 48;
    for (let i = 0; i < ribCount; i++) {
      const a = (i / ribCount) * Math.PI * 2;
      const rx = dx + Math.cos(a) * (R + 0.85);
      const rz = dz + Math.sin(a) * (R + 0.85);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 35.8, 1.45), msgConcreteMat);
      fin.position.set(rx, 10.0 + 17.9, rz);
      fin.rotation.y = -a;
      fin.castShadow = true;
      msg.add(fin);
    }

    // Crisp elevated outer circular concrete compression ring parapet at EXACT 46.0m!
    const compRing = new THREE.Mesh(new THREE.TorusGeometry(R + 0.4, 1.45, 8, 48), msgConcreteMat);
    compRing.rotation.x = Math.PI * 0.5;
    compRing.position.set(dx, 44.55, dz); // Top at 46.0m exact!
    compRing.castShadow = true;
    msg.add(compRing);

    // 3. ICONIC CONCAVE CABLE-SUSPENDED DISH ROOF DISC (outer rim 44.8m dipping smoothly to 40.6m oculus hub!)
    const dishRings = [
      [R,      44.6],
      [R * 0.72, 42.6],
      [R * 0.42, 41.2],
      [14.0,   40.6],
    ];
    const dishPos = [];
    const pushDishTri = (a, b, c) => dishPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let r = 0; r < dishRings.length - 1; r++) {
      const [rOut, yOut] = dishRings[r];
      const [rIn, yIn] = dishRings[r + 1];
      for (let i = 0; i < ribCount; i++) {
        const a0 = (i / ribCount) * Math.PI * 2;
        const a1 = ((i + 1) / ribCount) * Math.PI * 2;
        const pO0 = new THREE.Vector3(dx + Math.cos(a0) * rOut, yOut, dz + Math.sin(a0) * rOut);
        const pO1 = new THREE.Vector3(dx + Math.cos(a1) * rOut, yOut, dz + Math.sin(a1) * rOut);
        const pI0 = new THREE.Vector3(dx + Math.cos(a0) * rIn, yIn, dz + Math.sin(a0) * rIn);
        const pI1 = new THREE.Vector3(dx + Math.cos(a1) * rIn, yIn, dz + Math.sin(a1) * rIn);
        // Upward (+Y) normal in right-handed XZ (clockwise angle a0 -> a1 in XZ is inward cross!)
        pushDishTri(pO0, pI0, pI1);
        pushDishTri(pO0, pI1, pO1);
      }
    }
    const dishGeo = new THREE.BufferGeometry();
    dishGeo.setAttribute("position", new THREE.Float32BufferAttribute(dishPos, 3));
    dishGeo.computeVertexNormals();
    const dishMesh = new THREE.Mesh(dishGeo, msgRoofMat);
    dishMesh.receiveShadow = true;
    msg.add(dishMesh);

    // Central raised circular tension hub & radial roof cable ribs converging to the arena center!
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(14.2, 14.8, 1.8, 32), msgRoofMat);
    hub.position.set(dx, 41.2, dz);
    msg.add(hub);
    const hubGlow = new THREE.Mesh(new THREE.TorusGeometry(14.4, 0.45, 6, 32), msgGlowMat);
    hubGlow.rotation.x = Math.PI * 0.5;
    hubGlow.position.set(dx, 42.1, dz);
    msg.add(hubGlow);

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      addRibStrut(
        msg,
        new THREE.Vector3(dx + Math.cos(a) * R, 44.7, dz + Math.sin(a) * R),
        new THREE.Vector3(dx + Math.cos(a) * 14.0, 41.0, dz + Math.sin(a) * 14.0),
        0.55,
        0.55,
        msgRoofMat,
        false
      );
    }
  }

  // =========================================================================
  // 25. WASHINGTON SQUARE ARCH (Exact 23.5m Marble Triumphal Arch + Circular Fountain!)
  // =========================================================================
  {
    const wsaRot = (-32.77 * Math.PI) / 180;
    const wsaOrigin = latLonToLocal(40.731238, -73.997098);
    const wsaBaseY = sampleSidewalk(wsaOrigin.x, wsaOrigin.z);
    const wsa = placeAt(40.731238, -73.997098, wsaRot, wsaBaseY);
    wsa.name = "Washington_Square_Arch";
    wsa.userData = { heroBin: 1088400, heroName: "Washington Square Arch" };

    // 3 classical park monument materials -> 3 DC total!
    const wsaMarbleMat = createWeatheredStoneMaterial({
      color: 0xf4efe6,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.56,
      seed: 25.1,
    });
    const wsaGraniteMat = createWeatheredStoneMaterial({
      color: 0xc2bcb2,
      roughness: 0.84,
      metalness: 0.03,
      weathering: 0.65,
      envMapIntensity: 0.50,
      seed: 25.2,
    });
    const wsaWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2c82ac,
      emissive: new THREE.Color(0x4caad4),
      emissiveIntensity: 0.06,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: wsaWaterMat, dayBase: 0.06, baseIntensity: 0.95 });

    // 1. TRUE CARVED SEMICIRCULAR ROMAN TRIUMPHAL ARCHWAY (19.0m wide x 6.4m deep x 23.5m EXACT!)
    const archW = 19.0;
    const archD = 6.2;
    const archH = 18.2; // Main arch block up to entablature cornice
    const openR = 4.65; // True 9.3m wide semicircular tunnel opening!
    const springY = 9.4; // Apex at 9.4 + 4.65 = 14.05m!

    const archShape = new THREE.Shape();
    archShape.moveTo(-archW * 0.5, -1.5);
    archShape.lineTo( archW * 0.5, -1.5);
    archShape.lineTo( archW * 0.5, archH);
    archShape.lineTo(-archW * 0.5, archH);
    archShape.closePath();

    // True carved semicircular archway tunnel hole straight through the Tuckahoe marble mass!
    const archHole = new THREE.Path();
    archHole.moveTo(-openR, -1.5);
    archHole.lineTo(-openR, springY);
    archHole.absarc(0, springY, openR, Math.PI, 0, true);
    archHole.lineTo(openR, -1.5);
    archHole.closePath();
    archShape.holes.push(archHole);

    const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: archD, bevelEnabled: false, curveSegments: 22 });
    archGeo.translate(0, 0, -archD * 0.5);
    const archMesh = new THREE.Mesh(archGeo, wsaMarbleMat);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    wsa.add(archMesh);

    // Molded granite plaza apron & stepped marble pier pedestals flanking the open roadway
    addBox(wsa, 24.5, 1.8, 12.5, -1.55, wsaGraniteMat, 0, 0);
    addFoundationApron(wsa, 24.5, 12.5, 0, 0);
    for (const sx of [-7.1, 7.1]) {
      addBox(wsa, 5.4, 2.8, 7.0, 0.0, wsaMarbleMat, sx, 0); // Rusticated pier plinth
      addBox(wsa, 5.8, 0.75, 7.4, 2.6, wsaMarbleMat, sx, 0); // Pier base molding
      addBox(wsa, 5.7, 0.85, 7.2, springY - 0.35, wsaMarbleMat, sx, 0); // Impost spring cornice
      // Paired fluted Corinthian pilasters on BOTH North (-Z, 5th Ave) & South (+Z, Fountain) faces!
      for (const fz of [-3.25, 3.25]) {
        for (const dxP of [-1.85, 1.85]) {
          addBox(wsa, 0.85, 14.2, 0.65, 2.8, wsaMarbleMat, sx + dxP, fz);
        }
      }
      // Sculpted George Washington pier statues & Classical pedestals on the North (5th Ave, -Z) face!
      addBox(wsa, 1.8, 3.2, 1.4, 2.8, wsaMarbleMat, sx, -3.55);
      const statue = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 3.6, 8), wsaMarbleMat);
      statue.position.set(sx, 7.8, -3.55);
      wsa.add(statue);
    }

    // Projecting carved stone archivolt moldings & proud central keystone on BOTH faces!
    const archivoltGeo = makeSemicircularArchGeo(openR + 0.85, openR - 0.02, 0.75);
    for (const fz of [-3.22, 3.22]) {
      const av = new THREE.Mesh(archivoltGeo, wsaMarbleMat);
      av.position.set(0, springY, fz);
      wsa.add(av);
      addBox(wsa, 1.15, 1.85, 0.95, springY + openR - 0.25, wsaMarbleMat, 0, fz); // Keystone!
    }

    // Grand Projecting Classical Dentil Entablature Cornice, Carved Attic Frieze & Parapet Crest (17.8m -> 23.5m EXACT!)
    addBox(wsa, 20.6, 1.4, 7.6, 17.4, wsaMarbleMat, 0, 0); // Lower architrave & frieze
    addBox(wsa, 21.8, 1.35, 8.6, 18.8, wsaMarbleMat, 0, 0); // Deep overhanging Classical dentil cornice
    addBox(wsa, 19.4, 2.55, 6.4, 20.15, wsaMarbleMat, 0, 0); // Carved Roman attic inscription block
    addBox(wsa, 20.4, 0.80, 7.2, 22.70, wsaMarbleMat, 0, 0); // Top marble attic coping -> EXACT 23.5m!

    // 2. ICONIC CIRCULAR WASHINGTON SQUARE FOUNTAIN (exact real-world WGS84 40.730822, -73.997338!)
    wsa.updateMatrixWorld(true);
    const invWsa = wsa.matrixWorld.clone().invert();
    const fWorld = latLonToLocal(40.730822, -73.997338);
    const fY = sampleSidewalk(fWorld.x, fWorld.z);
    const fLocal = new THREE.Vector3(fWorld.x, fY, fWorld.z).applyMatrix4(invWsa);

    const fountain = new THREE.Group();
    fountain.position.copy(fLocal);
    wsa.add(fountain);
    addFoundationCylApron(fountain, 15.6, 15.6, 36, 0, 0);

    // Wide circular stepped granite plaza seating terrace rooted cleanly into park terrain
    const fPlaza = new THREE.Mesh(new THREE.CylinderGeometry(14.8, 15.6, 2.0, 36), wsaGraniteMat);
    fPlaza.position.y = -0.78;
    fPlaza.receiveShadow = true;
    fountain.add(fPlaza);
    // Classic wide circular white marble/limestone fountain basin rim (R = 10.6m)
    const fRim = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 11.3, 1.05, 36), wsaMarbleMat);
    fRim.position.y = 0.72;
    fRim.castShadow = true;
    fountain.add(fRim);
    // Sparkling cerulean circular reflecting fountain basin
    const fPool = new THREE.Mesh(new THREE.CylinderGeometry(9.85, 9.85, 0.35, 36), wsaWaterMat);
    fPool.position.y = 1.12;
    fountain.add(fPool);
    // Sculpted central circular stone nozzle drum + dramatic tall Washington Square arching jet plume!
    const fNozzle = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.25, 1.35, 18), wsaMarbleMat);
    fNozzle.position.y = 1.65;
    fountain.add(fNozzle);
    const fPlumeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 1.15, 6.2, 12), wsaWaterMat);
    fPlumeCore.position.y = 5.1;
    fountain.add(fPlumeCore);
    const fPlumeCrown = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 10), wsaWaterMat);
    fPlumeCrown.scale.set(1.25, 0.75, 1.25);
    fPlumeCrown.position.y = 8.1;
    fountain.add(fPlumeCrown);
  }

  // =========================================================================
  // 26. UNITED NATIONS HEADQUARTERS (154m Secretariat Slab + Curved General Assembly & Saucer Dome!)
  // =========================================================================
  {
    const unOrigin = latLonToLocal(40.748928, -73.968101);
    const unBaseY = sampleSidewalk(unOrigin.x, unOrigin.z);
    const un = placeAt(40.748928, -73.968101, GRID_ROT, unBaseY);
    un.name = "UN_Headquarters";
    un.userData = { heroBin: 1083875, heroName: "United Nations Headquarters" };

    // 3 iconic modernist materials -> 3 DC total!
    const unTex = makeFacadeTexture({
      bg: "#96ccc0",
      win: "#4e9c92",
      winDeep: "#2c6864",
      mullion: "#d6ebe6",
      sill: "#e2f2ee",
      cols: 12,
      rows: 22,
      winW: 0.84,
      winH: 0.76,
      horizontalBands: true,
      seedOffset: 26,
    });
    const unEm = makeFacadeTexture({
      lit: "#e6fff8",
      cols: 12,
      rows: 22,
      winW: 0.84,
      winH: 0.76,
      isEmissive: true,
      seedOffset: 26,
    });
    const unPbr = makeFacadePbrMap({
      cols: 12,
      rows: 22,
      winW: 0.84,
      winH: 0.76,
      matRough: 0.24,
      matMetal: 0.76,
      winRough: 0.08,
      winMetal: 0.64,
    });

    const unMarbleMat = createWeatheredStoneMaterial({
      color: 0xf2efe8,
      roughness: 0.76,
      metalness: 0.04,
      weathering: 0.48,
      seed: 26.1,
    });
    const unGlassMat = createImperfectGlassMaterial({
      color: 0xb6e4da,
      map: unTex,
      roughnessMap: unPbr,
      metalnessMap: unPbr,
      emissive: 0xdcf8f2,
      emissiveMap: unEm,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.72,
      paneW: 22 / 12,
      paneH: 48 / 22,
      rollerWave: 1.18,
      iridescence: 0.40,
      metricTile: [22, 48],
      roofMat: unMarbleMat,
      nightEmissives,
      baseIntensity: 1.15,
      seed: 26.2,
    });

    const unDomeMat = createPatinaMetalMaterial({
      color: 0x7e9ea4,
      roughness: 0.30,
      metalness: 0.64,
      patina: 0.32,
      patinaColor: 0x5c9a92,
      envMapIntensity: 1.25,
      seed: 26.3,
    });

    // 1. ICONIC 154m ULTRA-THIN TRANSLUCENT BLUE-GREEN GLASS SECRETARIAT SLAB (21.2m E-W x 86.4m N-S!)
    // Broad translucent seafoam blue-green curtain-wall glass faces East (East River) & West (1st Ave)
    addBox(un, 21.2, 150.5, 84.0, -3.5, unGlassMat, 0, 0);
    // Unmistakable COMPLETELY WINDOWLESS white Vermont marble North & South narrow shear end-walls!
    addBox(un, 21.8, 157.5, 2.2, -3.5, unMarbleMat, 0, -42.4);
    addBox(un, 21.8, 157.5, 2.2, -3.5, unMarbleMat, 0,  42.4);
    // 3 iconic horizontal mechanical grille louver bands (floors 6, 16, 28) + open rooftop crown screen -> EXACT 154.0m!
    for (const my of [26.0, 66.0, 108.0]) {
      addBox(un, 21.6, 5.0, 83.2, my, unDomeMat, 0, 0);
    }
    // Perforated rooftop cooling-tower crown frame rising flush to EXACT 154.0m!
    addBox(un, 21.6, 7.0, 82.8, 147.0, unDomeMat, 0, 0);
    addParapetRim(un, 21.8, 86.6, 152.6, 1.4, 1.1, unMarbleMat, 0, 0);

    // 2. CONFERENCE BUILDING & EAST RIVER TERRACE WING (East of Secretariat -> General Assembly, BIN 1083872!)
    addBox(un, 50.0, 25.0, 134.0, -4.5, unMarbleMat, 36.5, -62.0);
    // Sleek cantilevered riverfront glass conference galleries facing East River (+X)
    addBox(un, 2.0, 14.0, 124.0, 4.5, unGlassMat, 61.2, -62.0);
    addBox(un, 51.4, 1.4, 135.4, 20.2, unMarbleMat, 36.5, -62.0);

    // 3. ICONIC SWEEPING CONCAVE LIMESTONE GENERAL ASSEMBLY HALL & CENTRAL SAUCER DOME!
    // Positioned cleanly inside BIN 1083872 footprint north of Secretariat: ctr = (-24, -144), length 120m N-S!
    const gaCx = -24.0;
    const gaCz = -144.0;
    const gaSegs = 20;
    const gaLen = 118.0;

    // Build custom watertight sculpted pinched-waist limestone General Assembly Hall with sweeping saddle-curved roof!
    const gaPos = [];
    const pushGaTri = (a, b, c) => gaPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const leftTop = [], rightTop = [], leftBot = [], rightBot = [];
    for (let i = 0; i <= gaSegs; i++) {
      const t = i / gaSegs; // 0 = South (-85m), 1 = North (-203m)
      const u = (t - 0.5) * 2.0; // -1 .. +1
      const z = gaCz + (0.5 - t) * gaLen; // runs South -> North
      // Pinched-waist hourglass plan: 34m half-width at N/S flares -> 23.5m half-width at center!
      const halfW = 23.5 + 10.5 * (u * u);
      // Sweeping concave saddle roof: rises to 26.5m at North & South prows, dips gracefully to 18.2m at waist!
      const roofY = 18.2 + 8.3 * (u * u);
      leftBot.push(new THREE.Vector3(gaCx - halfW, -4.5, z));
      rightBot.push(new THREE.Vector3(gaCx + halfW, -4.5, z));
      leftTop.push(new THREE.Vector3(gaCx - halfW, roofY, z));
      rightTop.push(new THREE.Vector3(gaCx + halfW, roofY, z));
    }
    for (let i = 0; i < gaSegs; i++) {
      // West concave limestone flank (-X outward normal)
      pushGaTri(leftBot[i + 1], leftBot[i], leftTop[i]);
      pushGaTri(leftBot[i + 1], leftTop[i], leftTop[i + 1]);
      // East concave limestone flank (+X outward normal)
      pushGaTri(rightBot[i], rightBot[i + 1], rightTop[i + 1]);
      pushGaTri(rightBot[i], rightTop[i + 1], rightTop[i]);
      // Sweeping saddle-curved roof (+Y outward normal)
      pushGaTri(leftTop[i], rightTop[i], rightTop[i + 1]);
      pushGaTri(leftTop[i], rightTop[i + 1], leftTop[i + 1]);
    }
    // South (+Z) and North (-Z) end facade walls
    pushGaTri(leftBot[0], rightBot[0], rightTop[0]);
    pushGaTri(leftBot[0], rightTop[0], leftTop[0]);
    pushGaTri(rightBot[gaSegs], leftBot[gaSegs], leftTop[gaSegs]);
    pushGaTri(rightBot[gaSegs], leftTop[gaSegs], rightTop[gaSegs]);

    const gaGeo = new THREE.BufferGeometry();
    gaGeo.setAttribute("position", new THREE.Float32BufferAttribute(gaPos, 3));
    gaGeo.computeVertexNormals();
    const gaMesh = new THREE.Mesh(gaGeo, unMarbleMat);
    gaMesh.castShadow = true;
    gaMesh.receiveShadow = true;
    un.add(gaMesh);

    // Tall vertical glass-and-marble North General Assembly entrance facade facing UN Plaza (z = -203m)
    addBox(un, 52.0, 22.0, 1.6, 1.5, unGlassMat, gaCx, gaCz - gaLen * 0.5 - 0.2);
    for (let px = -24; px <= 24; px += 4.8) {
      addBox(un, 0.9, 25.0, 2.2, 0.0, unMarbleMat, gaCx + px, gaCz - gaLen * 0.5 - 0.6);
    }

    // ICONIC SHALLOW PATINATED METALLIC GENERAL ASSEMBLY SAUCER DOME rising cleanly from the saddle roof!
    const domeDrum = new THREE.Mesh(new THREE.CylinderGeometry(14.8, 15.6, 5.2, 32), unMarbleMat);
    domeDrum.position.set(gaCx, 19.8, gaCz);
    domeDrum.castShadow = true;
    un.add(domeDrum);
    const saucerDome = new THREE.Mesh(
      new THREE.SphereGeometry(15.2, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
      unDomeMat
    );
    saucerDome.scale.set(1.0, 0.56, 1.0);
    saucerDome.position.set(gaCx, 21.8, gaCz);
    saucerDome.castShadow = true;
    un.add(saucerDome);
    const oculusCap = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 1.2, 20), unDomeMat);
    oculusCap.position.set(gaCx, 30.2, gaCz);
    un.add(oculusCap);

    // Sculpted connecting lobby bridge linking Secretariat & General Assembly
    addBox(un, 24.0, 17.0, 48.0, -3.5, unGlassMat, -4.0, -64.0);

    // Dark-granite foundation aprons (-2.40m..+0.05m) + First Ave Secretariat & UN Plaza GA Portals
    addFoundationApron(un, 21.8, 86.6, 0, 0);
    addFoundationApron(un, 50.0, 134.0, 36.5, -62.0);
    addFoundationApron(un, 24.0, 48.0, -4.0, -64.0);
    addFoundationApron(un, 52.0, 118.0, gaCx, gaCz);

    addGrandRevolvingPortal(un, -10.6, 0, -Math.PI * 0.5, 14.5, 8.8, {
      frameMat: unDomeMat,
      surroundMat: unMarbleMat,
      style: "modern",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 3.95,
    });
    addGrandRevolvingPortal(un, gaCx, gaCz - gaLen * 0.5, Math.PI, 16.0, 9.4, {
      frameMat: unDomeMat,
      surroundMat: unMarbleMat,
      style: "modern",
      revolvingCount: 3,
      canopyDepth: 3.2,
      canopyY: 4.05,
    });
  }

  // =========================================================================
  // 27. METROPOLITAN MUSEUM OF ART (5th Ave & 80th–84th St — Beaux-Arts Palace + Glass Wings!)
  // =========================================================================
  {
    const metOrigin = latLonToLocal(40.779489, -73.963550);
    const metBaseY = sampleSidewalk(metOrigin.x, metOrigin.z);
    const met = placeAt(40.779489, -73.963550, GRID_ROT, metBaseY);
    met.name = "Metropolitan_Museum_of_Art";
    met.userData = { heroBin: 1083810, heroName: "Metropolitan Museum of Art" };

    function metLocalGroundY(lx, lz) {
      const wx = metOrigin.x + lx * Math.cos(GRID_ROT) + lz * Math.sin(GRID_ROT);
      const wz = metOrigin.z - lx * Math.sin(GRID_ROT) + lz * Math.cos(GRID_ROT);
      return sampleSidewalk(wx, wz) - metBaseY;
    }

    // 4 museum-grade Beaux-Arts + Central Park glass wing materials -> 4 DC total!
    const metStoneMat = createWeatheredStoneMaterial({
      color: 0xeadfcb,
      roughness: 0.80,
      metalness: 0.04,
      weathering: 0.58,
      seed: 27.1,
    });
    const metGlassMat = createImperfectGlassMaterial({
      color: 0x9ac6e4,
      emissive: 0xffe0a0,
      roughness: 0.08,
      metalness: 0.58,
      envMapIntensity: 1.65,
      paneW: 2.6,
      paneH: 3.6,
      rollerWave: 1.05,
      iridescence: 0.38,
      nightEmissives,
      baseIntensity: 1.35,
      seed: 27.2,
    });

    const metRoofMat = createPatinaMetalMaterial({
      color: 0x5c847b,
      roughness: 0.42,
      metalness: 0.40,
      patina: 0.72,
      patinaColor: 0x4f9a88,
      envMapIntensity: 0.94,
      seed: 27.3,
    });
    const metWaterMat = new THREE.MeshStandardMaterial({
      color: 0x2c82ac,
      emissive: new THREE.Color(0x4baad4),
      emissiveIntensity: 0.06,
      roughness: 0.10,
      metalness: 0.48,
      envMapIntensity: 1.45,
    });
    nightEmissives.push({ mat: metWaterMat, dayBase: 0.06, baseIntensity: 0.90 });

    // Sample exact sloped 5th Avenue sidewalk across the 51m Grand Steps & flanking Koch Plaza!
    const swCenter = metLocalGroundY(98.5, 0.0);
    const swNorth = metLocalGroundY(98.5, -26.0);
    const swSouth = metLocalGroundY(98.5, 26.0);
    // Start steps cleanly below the lowest downhill sidewalk edge so ZERO vertical retaining cliff blocks 5th Ave!
    const stepsBottomY = Math.min(swCenter, swSouth) - 0.10;
    const porticoY = Math.max(swCenter + 2.86, swNorth + 2.00);
    const metNumSteps = Math.max(12, Math.round((porticoY - stepsBottomY) / 0.22));
    const metStepRise = (porticoY - stepsBottomY) / metNumSteps;

    // 1. GRAND 5TH AVENUE BEAUX-ARTS PALACE WING (300m long along 5th Ave, facing East +X!)
    // Raised rusticated pale Indiana limestone stylobate & East 5th Ave main palace block (X = +36..+82, Z = -146..+146)
    addBox(met, 46.0, 27.5, 292.0, -5.0, metStoneMat, 59.0, 0.0);
    addFoundationApron(met, 46.0, 292.0, 59.0, 0.0);
    addFoundationApron(met, 8.5, 72.0, 84.5, 0.0);
    addFoundationApron(met, 38.0, 76.0, -58.0, 102.0);
    addFoundationApron(met, 34.0, 38.0, -58.0, 0.0);
    // Crisp classical overhanging dentil cornice & attic balustrade spanning the full 292m facade
    addBox(met, 49.0, 2.2, 296.0, 21.8, metStoneMat, 59.0, 0.0);
    addParapetRim(met, 47.4, 293.4, 24.0, 2.0, 1.4, metStoneMat, 59.0, 0.0);

    // Pitched patinated-copper Beaux-Arts gallery roofs crowning the North & South 5th Ave wings
    const wingRoofGeo = new THREE.CylinderGeometry(1.0, 1.38, 5.6, 4);
    wingRoofGeo.rotateY(Math.PI * 0.25);
    for (const wz of [-92.0, 92.0]) {
      const wr = new THREE.Mesh(wingRoofGeo, metRoofMat);
      wr.scale.set(20.5, 1.0, 52.0);
      wr.position.set(59.0, 27.6, wz);
      wr.castShadow = true;
      met.add(wr);
    }

    // Symmetrical Beaux-Arts arched niches & paired pilasters along North & South 5th Ave flanks!
    for (const wz of [-132, -114, -96, -78, -60, 60, 78, 96, 114, 132]) {
      addBox(met, 1.0, 12.5, 5.4, 7.2, metGlassMat, 82.1, wz);
      addBox(met, 1.6, 16.0, 1.5, 6.0, metStoneMat, 82.4, wz - 4.4);
      addBox(met, 1.6, 16.0, 1.5, 6.0, metStoneMat, 82.4, wz + 4.4);
    }

    // 2. MONUMENTAL CENTRAL 3-ARCH BEAUX-ARTS PORTICO & FLUTED CORINTHIAN COLUMNS (X = +82..+89, Z = -36..+36!)
    addBox(met, 8.5, 31.0, 72.0, -5.0, metStoneMat, 84.5, 0.0);
    addBox(met, 10.2, 3.8, 74.4, 25.0, metStoneMat, 85.0, 0.0); // Grand attic entablature
    // 3 Great Hall elevated classical skylight domes rising behind the central portico -> 31.0m peak!
    for (const dz of [-20.0, 0.0, 20.0]) {
      const hallDome = new THREE.Mesh(
        new THREE.SphereGeometry(8.8, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
        metGlassMat
      );
      hallDome.scale.set(1.0, 0.58, 1.0);
      hallDome.position.set(60.0, 25.8, dz);
      met.add(hallDome);
    }

    // 3 TRUE CARVED SEMICIRCULAR ARCHED PORTICO OPENINGS facing 5th Ave (+X)!
    // Recessed cleanly behind the ornate double bronze doors & glowing sunburst fanlights (zero glass bleed!)
    const metArchRim = makeSemicircularArchGeo(6.2, 5.1, 1.8);
    metArchRim.rotateY(Math.PI * 0.5);
    const metArchGlass = makeSemicircularArchGeo(5.15, 0, 0.5);
    metArchGlass.rotateY(Math.PI * 0.5);
    const upperGlassBot = Math.min(14.8, porticoY + 4.4);
    for (const az of [-18.0, 0.0, 18.0]) {
      if (15.4 - upperGlassBot > 0.3) {
        addBox(met, 0.45, 15.4 - upperGlassBot, 10.2, upperGlassBot, metGlassMat, 88.05, az);
      }
      const aG = new THREE.Mesh(metArchGlass, metGlassMat);
      aG.position.set(88.05, 15.4, az);
      met.add(aG);
      const aR = new THREE.Mesh(metArchRim, metStoneMat);
      aR.position.set(88.9, 15.4, az);
      met.add(aR);
    }

    // 8 GIANT PAIRED FLUTED CORINTHIAN COLUMNS framing the 3 monumental arches (+ iconic uncut attic blocks!)
    const colPedTop = porticoY + 1.05;
    const colShaftH = Math.max(10.0, 22.8 - colPedTop);
    const metColZs = [-28.5, -25.2, -10.5, -7.2, 7.2, 10.5, 25.2, 28.5];
    for (const cz of metColZs) {
      addBox(met, 2.8, colPedTop + 2.0, 2.8, -2.0, metStoneMat, 89.6, cz); // Molded column pedestal rising above portico!
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.08, colShaftH, 14), metStoneMat);
      col.position.set(89.6, colPedTop + colShaftH * 0.5, cz);
      col.castShadow = true;
      met.add(col);
      addBox(met, 2.6, 1.5, 2.6, 22.8, metStoneMat, 89.6, cz); // Corinthian capital
    }
    // Iconic sculpted-stone uncut pedestal blocks crowning the cornice above each paired column group!
    for (const bz of [-26.8, -8.8, 8.8, 26.8]) {
      addBox(met, 3.2, 2.8, 5.4, 28.2, metStoneMat, 89.4, bz);
    }

    // ICONIC HANGING CRIMSON & GOLD EXHIBITION BANNERS along the 5th Ave Corinthian Colonnade (0 extra DC!)
    const bannerBot = Math.max(9.2, porticoY + 1.35);
    const bannerH = Math.max(8.5, 20.5 - bannerBot);
    for (const bz of [-34.0, -26.85, -8.85, 8.85, 26.85, 34.0]) {
      const bx = 90.85;
      // Rich crimson cloth banner body hanging cleanly above portico pedestals
      addTintedBox(met, 0.14, bannerH, 2.15, bannerBot, metStoneMat, bx, bz, 0x9e1c2e, true);
      // Gleaming gold upper/lower exhibition trim borders & stylized gold museum medallion stripe
      addTintedBox(met, 0.18, 0.68, 2.18, bannerBot + bannerH - 0.85, metStoneMat, bx + 0.02, bz, 0xd6a438, false);
      addTintedBox(met, 0.18, 0.68, 2.18, bannerBot + 0.15, metStoneMat, bx + 0.02, bz, 0xd6a438, false);
      addTintedBox(met, 0.18, 1.75, 1.35, bannerBot + bannerH * 0.44, metStoneMat, bx + 0.03, bz, 0xd6a438, false);
      // Dark-bronze top & bottom hanging crossbar brackets anchored to columns
      addTintedBox(met, 1.25, 0.14, 2.55, bannerBot + bannerH + 0.02, metRoofMat, bx - 0.55, bz, 0x4a3b2a, false);
      addTintedBox(met, 1.25, 0.14, 2.55, bannerBot - 0.12, metRoofMat, bx - 0.55, bz, 0x4a3b2a, false);
    }

    // 3. BROAD MONUMENTAL 5TH AVE GRANITE GRAND STEPS (0.00m CLIFF!), TRIPLE BRONZE PORTALS & SLOPED KOCH PLAZA!
    // Ground-hugging stepped Koch Plaza terraces strictly flanking North (-138..-27) & South (+27..+138)
    // so the central 54m Grand Steps meet the real 5th Ave +0.44m sidewalk DEAD-FLUSH with ZERO cliff wall!
    for (const [zStart, zEnd, segN] of [
      [-138.0, -27.2, 6],
      [27.2, 138.0, 6],
    ]) {
      const segLen = (zEnd - zStart) / segN;
      for (let i = 0; i < segN; i++) {
        const zMid = zStart + (i + 0.5) * segLen;
        const localTopY = metLocalGroundY(95.0, zMid) + 0.03;
        addBox(met, 17.5, 4.5, segLen + 0.12, localTopY - 4.5, metStoneMat, 91.2, zMid);
      }
    }

    // Central 51m-wide Monumental Granite Grand Steps descending seamlessly straight into the sloped 5th Ave sidewalk!
    addClassicalMonumentSteps(met, 90.4, 0.0, Math.PI * 0.5, 51.0, metNumSteps, 0.48, metStepRise, {
      baseY: stepsBottomY,
      stoneMat: metStoneMat,
      stoneTint: 0xc8c0b4,
      portalMat: metStoneMat,
      bronzeMat: metRoofMat,
      bronzeTint: 0x4a3b2a,
      cheekWidth: 1.55,
      cheekMinHeightPos: Math.max(1.35, swNorth - stepsBottomY + 1.15),
      cheekMinHeightNeg: Math.max(1.35, swSouth - stepsBottomY + 1.15),
      sidewalkYAtLocalX: (rx) => metLocalGroundY(98.5, -rx) - stepsBottomY,
      landingDepth: 0.8,
      portalZ: -1.7,
      portalCount: 3,
      portalSpacing: 18.0,
      portalWidth: 8.4,
      portalHeight: 4.55,
      archStyle: "semicircular",
    });
    // Twin Iconic David H. Koch Plaza Reflecting Fountains flanking the grand stairs (Z = ±54m)!
    for (const fz of [-54.0, 54.0]) {
      const fBaseY = metLocalGroundY(94.5, fz) + 0.04;
      addBox(met, 9.6, 3.2, 18.4, fBaseY - 2.0, metStoneMat, 94.5, fz);
      addBox(met, 8.2, 0.35, 16.8, fBaseY + 1.0, metWaterMat, 94.5, fz);
      for (const pz of [-5.2, 0.0, 5.2]) {
        const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.52, 3.6, 8), metWaterMat);
        jet.position.set(94.5, fBaseY + 2.9, fz + pz);
        met.add(jet);
      }
    }

    // 4. INTERIOR COURTYARD GALLERY WINGS & GLAZED MODERN CENTRAL PARK GLASS WINGS (X = -82..+38!)
    // Classic central museum gallery blocks surrounding interior sculpture courts
    addBox(met, 82.0, 24.0, 38.0, -5.0, metStoneMat, -4.0, 0.0);     // Central spine
    addBox(met, 76.0, 22.0, 34.0, -5.0, metStoneMat, -2.0, -118.0);  // North gallery wing
    addBox(met, 76.0, 22.0, 34.0, -5.0, metStoneMat, -2.0,  118.0);  // South gallery wing
    addBox(met, 34.0, 22.0, 220.0, -5.0, metStoneMat, -24.0, 0.0);   // West interior spine

    // Glazed Modern Glass Courtyard Skylights (American Wing & Petrie European Sculpture Court!)
    for (const cz of [-59.0, 59.0]) {
      addBox(met, 46.0, 20.5, 76.0, -4.0, metStoneMat, 14.0, cz);
      // Luminous pitched crystal skylight roof spanning the interior glass courtyard!
      const skyRoof = new THREE.Mesh(wingRoofGeo, metGlassMat);
      skyRoof.scale.set(20.0, 1.0, 36.0);
      skyRoof.position.set(14.0, 19.2, cz);
      met.add(skyRoof);
    }

    // Iconic Sloped Glass TEMPLE OF DENDUR (Sackler Wing, NW corner facing Central Park!)
    const dendurPos = [];
    const pushDTri = (a, b, c) => dendurPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    // Sloped outward-leaning crystal glass pavilion (X = -78..-40, Z = -142..-80)
    const dB = [
      new THREE.Vector3(-76, -4, -82),
      new THREE.Vector3(-40, -4, -82),
      new THREE.Vector3(-40, -4, -142),
      new THREE.Vector3(-76, -4, -142),
    ];
    const dT = [
      new THREE.Vector3(-64, 21.5, -82),
      new THREE.Vector3(-40, 21.5, -82),
      new THREE.Vector3(-40, 21.5, -142),
      new THREE.Vector3(-64, 21.5, -142),
    ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      pushDTri(dB[i], dB[j], dT[j]);
      pushDTri(dB[i], dT[j], dT[i]);
    }
    pushDTri(dT[0], dT[1], dT[2]);
    pushDTri(dT[0], dT[2], dT[3]);
    const dendurGeo = new THREE.BufferGeometry();
    dendurGeo.setAttribute("position", new THREE.Float32BufferAttribute(dendurPos, 3));
    dendurGeo.computeVertexNormals();
    const dendurMesh = new THREE.Mesh(dendurGeo, metGlassMat);
    dendurMesh.castShadow = true;
    met.add(dendurMesh);

    // Iconic Robert Lehman Glass Pyramid Pavilion (West Central Park edge, X = -64, Z = 0)
    addBox(met, 34.0, 18.0, 38.0, -5.0, metStoneMat, -58.0, 0.0);
    const lehmanPyr = new THREE.Mesh(new THREE.ConeGeometry(18.0, 10.5, 4), metGlassMat);
    lehmanPyr.rotation.y = Math.PI * 0.25;
    lehmanPyr.position.set(-58.0, 18.2, 0.0);
    met.add(lehmanPyr);

    // Modern & Contemporary SW Glass Courtyard Wing facing Central Park (X = -76..-40, Z = +66..+140)
    addBox(met, 38.0, 22.5, 76.0, -5.0, metGlassMat, -58.0, 102.0);
    addParapetRim(met, 38.6, 76.6, 17.2, 1.4, 1.1, metStoneMat, -58.0, 102.0);
  }

  // =========================================================================
  // 28. 40 WALL STREET (Exact 282.5m Neo-Gothic Limestone Tower + Green Copper Pyramid Spire!)
  // =========================================================================
  {
    const ws40 = placeAt(40.707031, -74.009797, FIDI_WALL_ROT);
    ws40.name = "Wall_Street_40";
    ws40.userData = { heroBin: 1001018, heroName: "40 Wall Street" };

    // 2 ultra-clean museum-grade materials (exact Woolworth recipe: 2 DC total!)
    const ws40CopperMat = createPatinaMetalMaterial({
      color: 0x5ca894,
      roughness: 0.38,
      metalness: 0.42,
      patina: 0.80,
      patinaColor: 0x4ea28a,
      envMapIntensity: 0.98,
      seed: 28.1,
    });
    const ws40StoneMat = createWeatheredStoneMaterial({
      color: 0xf0e7d6,
      map: decoTex,
      emissive: 0xffe09c,
      emissiveMap: decoEm,
      roughness: 0.78,
      metalness: 0.05,
      weathering: 0.64,
      metricTile: [18, 40],
      roofMat: ws40CopperMat,
      nightEmissives,
      baseIntensity: 1.10,
      seed: 28.2,
    });

    // 1. Irregular FiDi Block Neo-Gothic Limestone Base fitting BIN 1001018 cleanly (-2m -> 58m)
    addBox(ws40, 44.0, 60.0, 56.0, -2.0, ws40StoneMat, 11.0, 0.0);
    addBox(ws40, 23.0, 54.0, 20.0, -2.0, ws40StoneMat, -22.0, -18.5); // NW Pine St wing
    addFoundationApron(ws40, 44.0, 56.0, 11.0, 0.0);
    addFoundationApron(ws40, 23.0, 20.0, -22.0, -18.5);

    // 40 Wall Street South Grand Art Deco / Neo-Gothic Bronze Portal & Pine St North Portal
    addGrandRevolvingPortal(ws40, 11.0, 28.0, 0, 13.6, 10.4, {
      frameMat: ws40CopperMat,
      frameTint: 0x3b423a,
      accentMat: ws40CopperMat,
      accentTint: 0x5c8a7a,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xeee5d4,
      style: "deco",
      revolvingCount: 2,
      canopyDepth: 3.0,
      canopyY: 4.1,
    });
    addGrandRevolvingPortal(ws40, 11.0, -28.0, Math.PI, 9.6, 7.8, {
      frameMat: ws40CopperMat,
      frameTint: 0x3b423a,
      surroundMat: sharedPortalStoneMat,
      surroundTint: 0xeee5d4,
      style: "deco",
      revolvingCount: 1,
      canopyDepth: 2.5,
      canopyY: 3.85,
    });

    // 2. Dramatic Neo-Gothic Wedding-Cake Limestone Setbacks (58m -> 226m, centered at x = +10, z = -2)
    const tx = 10.0;
    const tz = -2.0;
    addBox(ws40, 39.0, 60.0, 42.0,  58.0, ws40StoneMat, tx, tz); // -> 118m
    addBox(ws40, 32.0, 54.0, 33.0, 118.0, ws40StoneMat, tx, tz); // -> 172m
    addBox(ws40, 25.0, 38.0, 25.0, 172.0, ws40StoneMat, tx, tz); // -> 210m
    // Upper Neo-Gothic Crown Lantern Stage (210m -> 227m) + 4 Corner Gothic Turret Pinnacles!
    addBox(ws40, 19.6, 17.0, 19.6, 210.0, ws40StoneMat, tx, tz);
    for (const sx of [-10.8, 10.8]) {
      for (const sz of [-10.8, 10.8]) {
        addBox(ws40, 3.2, 18.0, 3.2, 206.0, ws40StoneMat, tx + sx, tz + sz);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(2.2, 12.0, 4), ws40CopperMat);
        pin.rotation.y = Math.PI * 0.25;
        pin.position.set(tx + sx, 230.0, tz + sz);
        ws40.add(pin);
      }
    }

    // 3. UNMISTAKABLE TALL GREEN OXIDIZED-COPPER PYRAMID SPIRE reaching EXACT 282.5m!
    // Crisp oxidized-copper mansard cornice collar at 227m
    addBox(ws40, 21.0, 2.0, 21.0, 226.0, ws40CopperMat, tx, tz);
    // Steep 4-sided green oxidized-copper pyramid (227.5m -> 271.5m!)
    const pyramid = new THREE.Mesh(new THREE.ConeGeometry(13.8, 44.0, 4), ws40CopperMat);
    pyramid.rotation.y = Math.PI * 0.25;
    pyramid.position.set(tx, 227.5 + 22.0, tz);
    pyramid.castShadow = true;
    ws40.add(pyramid);
    // Sculpted copper dormer hip ribs running up all 4 pyramid edges + crown lantern collar
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      addRibStrut(
        ws40,
        new THREE.Vector3(tx + Math.cos(a) * 13.8, 227.5, tz + Math.sin(a) * 13.8),
        new THREE.Vector3(tx + Math.cos(a) * 1.1, 270.0, tz + Math.sin(a) * 1.1),
        0.72,
        0.72,
        ws40CopperMat,
        false
      );
    }
    const lanternCap = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.2, 4.0, 8), ws40CopperMat);
    lanternCap.position.set(tx, 270.5, tz);
    ws40.add(lanternCap);
    // Slender copper-steel spire needle reaching EXACT 282.5m!
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.72, 10.5, 8), ws40CopperMat);
    needle.position.set(tx, 272.0 + 5.25, tz); // 272.0 + 10.5 = EXACT 282.5m!
    ws40.add(needle);
  }

  // =========================================================================
  // 29. NEW YORK STOCK EXCHANGE (18 Broad St — Beaux-Arts Marble Temple + 6 Corinthian Columns!)
  // =========================================================================
  {
    const nyseRot = (-27.47 * Math.PI) / 180;
    const nyse = placeAt(40.706925, -74.011271, nyseRot);
    nyse.name = "New_York_Stock_Exchange";
    nyse.userData = { heroBin: 1078981, heroName: "New York Stock Exchange" };

    // 3 classic Beaux-Arts temple materials -> 3 DC total!
    const nyseMarbleMat = createWeatheredStoneMaterial({
      color: 0xf4f0e8,
      roughness: 0.78,
      metalness: 0.04,
      weathering: 0.52,
      seed: 29.1,
    });
    const nyseGlassMat = createImperfectGlassMaterial({
      color: 0x7ea6c8,
      emissive: 0xffd888,
      roughness: 0.09,
      metalness: 0.56,
      envMapIntensity: 1.60,
      paneW: 2.2,
      paneH: 3.6,
      rollerWave: 0.90,
      iridescence: 0.28,
      nightEmissives,
      baseIntensity: 1.45,
      seed: 29.2,
    });

    const nyseBronzeMat = createPatinaMetalMaterial({
      color: 0x5c4b37,
      roughness: 0.28,
      metalness: 0.80,
      patina: 0.14,
      patinaColor: 0x4e7464,
      envMapIntensity: 1.28,
      seed: 29.3,
    });

    // 1. Rusticated Georgia White Marble Ground Plinth Base (44.4m E-W x 40.4m N-S, -2m -> 10.5m)
    addBox(nyse, 44.0, 12.5, 40.0, -2.0, nyseMarbleMat, 0, 0);
    addFoundationApron(nyse, 44.0, 40.0, 0, 0);
    addBox(nyse, 45.2, 1.1, 41.2, 9.8, nyseMarbleMat, 0, 0); // Molded podium cornice belt

    // Broad Street Iconic Georgia White-Marble Steps rising beneath the 6 Corinthian Columns
    // into Recessed Bronze & Glass Trading-Floor Entrance Portals!
    addClassicalMonumentSteps(nyse, 22.0, 0.0, Math.PI * 0.5, 27.6, 5, 0.52, 0.22, {
      stoneMat: nyseMarbleMat,
      portalMat: nyseMarbleMat,
      bronzeMat: nyseBronzeMat,
      cheekWidth: 1.25,
      landingDepth: 1.4,
      portalZ: 0.0,
      portalCount: 3,
      portalSpacing: 9.2,
      portalWidth: 5.0,
      portalHeight: 5.4,
      archStyle: "classical",
    });
    // Flanking outer recessed bronze-and-glass Broad St trading-floor entrance bays
    for (const pz of [-16.2, 16.2]) {
      addBox(nyse, 0.9, 6.8, 3.2, 0.2, nyseBronzeMat, 21.85, pz);
      addTintedBox(nyse, 0.14, 1.5, 2.8, 7.0, sharedWarmLobbyMat, 22.15, pz, null, false);
      addBox(nyse, 1.4, 8.8, 1.0, 0.0, nyseMarbleMat, 22.1, pz - 2.0);
      addBox(nyse, 1.4, 8.8, 1.0, 0.0, nyseMarbleMat, 22.1, pz + 2.0);
    }

    // 2. Main Beaux-Arts Trading Hall Marble Volume behind the East Broad St Colonnade (X = -22..+18.4)
    addBox(nyse, 39.8, 30.5, 40.0, 10.5, nyseMarbleMat, -2.0, 0);
    // Raised monumental skylight attic block reaching EXACT 44.5m DoITT height!
    addBox(nyse, 30.0, 3.5, 32.0, 41.0, nyseMarbleMat, -4.0, 0);
    addBox(nyse, 24.0, 1.2, 24.0, 43.3, nyseGlassMat, -4.0, 0); // Trading hall roof skylight

    // Massive flanking Beaux-Arts corner marble anta piers framing the Broad St (+X) portico!
    for (const sz of [-17.6, 17.6]) {
      addBox(nyse, 6.2, 21.5, 5.2, 10.5, nyseMarbleMat, 19.6, sz);
    }

    // Recessed Tall Gridded Bronze-and-Glass Trading Floor Curtain Window behind the 6 columns!
    addBox(nyse, 1.2, 18.8, 29.8, 10.6, nyseGlassMat, 18.4, 0);
    for (let mz = -12; mz <= 12; mz += 4.0) {
      addBox(nyse, 0.75, 18.8, 0.45, 10.6, nyseBronzeMat, 19.0, mz);
    }
    for (const my of [15.2, 19.8, 24.4]) {
      addBox(nyse, 0.75, 0.55, 29.8, my, nyseBronzeMat, 19.0, 0);
    }

    // 3. ICONIC 6 TALL FLUTED CORINTHIAN WHITE MARBLE COLUMNS facing East (+X) onto Broad Street!
    const nyseColZs = [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5];
    for (const cz of nyseColZs) {
      // Molded Attic column base
      addBox(nyse, 2.5, 1.2, 2.5, 10.5, nyseMarbleMat, 21.2, cz);
      // Tall fluted Corinthian column shaft (16.2m tall!)
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.98, 16.2, 16), nyseMarbleMat);
      col.position.set(21.2, 11.7 + 8.1, cz);
      col.castShadow = true;
      nyse.add(col);
      // Wide sculpted Corinthian capital abacus
      addBox(nyse, 2.5, 1.4, 2.5, 27.9, nyseMarbleMat, 21.2, cz);
    }
    // Symmetrical West (New St) recessed colonnade & tall trading hall window so all 360° views shine!
    addBox(nyse, 1.0, 17.5, 28.0, 11.0, nyseGlassMat, -21.9, 0);
    for (const cz of nyseColZs) {
      const wCol = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 16.2, 12), nyseMarbleMat);
      wCol.position.set(-22.2, 11.7 + 8.1, cz);
      nyse.add(wCol);
    }

    // 4. DEEP CLASSICAL ENTABLATURE & SCULPTED TRIANGULAR PEDIMENT crowning Broad St (+X)!
    addBox(nyse, 45.8, 3.2, 41.8, 29.2, nyseMarbleMat, 0.2, 0); // Continuous Classical architrave & dentil cornice
    addParapetRim(nyse, 44.6, 40.6, 32.4, 2.2, 1.3, nyseMarbleMat, -0.2, 0);

    // Sculpted Triangular Classical Pediment (extruded along X, facing East onto Broad St!)
    const pedW = 40.8;
    const pedH = 8.4;
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-pedW * 0.5, 0);
    pedShape.lineTo( pedW * 0.5, 0);
    pedShape.lineTo(0, pedH);
    pedShape.closePath();
    const pedGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 4.8, bevelEnabled: false });
    pedGeo.translate(0, 0, -2.4);
    pedGeo.rotateY(Math.PI * 0.5);
    const pedMesh = new THREE.Mesh(pedGeo, nyseMarbleMat);
    pedMesh.position.set(20.2, 32.4, 0);
    pedMesh.castShadow = true;
    nyse.add(pedMesh);

    // Proud projecting raking Classical cornice moldings framing both slopes of the triangular pediment!
    addRibStrut(
      nyse,
      new THREE.Vector3(22.9, 32.3, -pedW * 0.5 - 0.6),
      new THREE.Vector3(22.9, 32.4 + pedH + 0.55, 0),
      1.25,
      1.35,
      nyseMarbleMat,
      true
    );
    addRibStrut(
      nyse,
      new THREE.Vector3(22.9, 32.3, pedW * 0.5 + 0.6),
      new THREE.Vector3(22.9, 32.4 + pedH + 0.55, 0),
      1.25,
      1.35,
      nyseMarbleMat,
      true
    );

    // Sculpted Allegorical Tympanum Marble Statuary Figures ("Integrity Protecting the Works of Man")!
    const figSpec = [
      [0.0, 5.4, 1.2],   // Central towering Integrity figure
      [-4.6, 4.2, 0.95], [4.6, 4.2, 0.95],
      [-9.2, 3.0, 0.85], [9.2, 3.0, 0.85],
      [-13.8, 1.9, 0.75], [13.8, 1.9, 0.75],
    ];
    for (const [fz, fh, fw] of figSpec) {
      const fig = new THREE.Mesh(new THREE.CylinderGeometry(fw * 0.45, fw * 0.62, fh, 8), nyseMarbleMat);
      fig.position.set(22.75, 32.5 + fh * 0.5, fz);
      nyse.add(fig);
    }
  }

  // Optional Wave-2/Wave-3 district landmark builders (each receives the shared `ctx` before batching!)
  if (Array.isArray(extraBuilders)) {
    for (const builder of extraBuilders) {
      if (typeof builder === "function") builder(ctx);
    }
  }

  // Extract globally-shared street-detail meshes (3 DC total city-wide, 0 shadow DC!) & batch every landmark cleanly
  finalizeLandmarkGroup(group);

  // Phase-9 Spatial-Zone Static Mega-Batching Pass:
  // Collapses 360+ per-landmark meshes into <= 38 spatial-zone meshes (15-28 active DCs/frame w/ shadows)
  // while preserving 100% of custom imperfect-glass / weathered-stone / patina-metal shaders,
  // procedural facade maps (via WebGL2 sampler2DArray), night emissive curves, shadows, and exact
  // per-triangle click-inspector raycasting across all 89 Hero Landmarks!
  const megaBatch = megaBatchHeroLandmarksByZone(group, nightEmissives, maxAnisoCap);
  const { landmarks, heroBounds, getLandmarkAt, updateMegaNight } = megaBatch;

  // Precompute world-space XZ bounds on HeroZone_* mega-batch meshes for zero-GC tactical distance culling
  const heroStreetDetailsObj = group.getObjectByName("Hero_Landmark_Street_Details");
  const heroZoneCullEntries = [];
  group.updateMatrixWorld(true);
  const _hzBox = new THREE.Box3();
  group.traverse((obj) => {
    if (!obj || !obj.isMesh || !obj.name || !obj.name.startsWith("HeroZone_")) return;
    if (!obj.geometry) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    _hzBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    heroZoneCullEntries.push({
      mesh: obj,
      minX: _hzBox.min.x,
      maxX: _hzBox.max.x,
      minZ: _hzBox.min.z,
      maxZ: _hzBox.max.z,
    });
  });

  function setDistanceCull(refX, refZ, maxDist = Infinity, hideStreetDetails = false) {
    if (heroStreetDetailsObj) {
      const showDetails = !hideStreetDetails;
      if (heroStreetDetailsObj.visible !== showDetails) heroStreetDetailsObj.visible = showDetails;
    }
    const cull = Number.isFinite(maxDist) && Number.isFinite(refX) && Number.isFinite(refZ);
    const maxDistSq = cull ? maxDist * maxDist : Infinity;
    for (let i = 0; i < heroZoneCullEntries.length; i++) {
      const e = heroZoneCullEntries[i];
      let show = true;
      if (cull) {
        const dx = refX < e.minX ? e.minX - refX : refX > e.maxX ? refX - e.maxX : 0.0;
        const dz = refZ < e.minZ ? e.minZ - refZ : refZ > e.maxZ ? refZ - e.maxZ : 0.0;
        show = dx * dx + dz * dz <= maxDistSq;
      }
      if (e.mesh.visible !== show) e.mesh.visible = show;
    }
  }

  function update(time, nightFactor) {
    updateMegaNight(nightFactor);
    for (let i = 0; i < nightEmissives.length; i++) {
      const item = nightEmissives[i];
      const nf = item.nightOnly ? Math.max(0, (nightFactor - 0.35) / 0.65) : nightFactor;
      let intensity = (item.dayBase || 0) + item.baseIntensity * nf;
      if (item.pulse) {
        intensity *= 0.48 + 0.52 * Math.sin(time * item.pulse);
      }
      if (item.colorCycle && nf > 0.05) {
        const hue = (0.08 + 0.05 * Math.sin(time * 0.15) + 1) % 1;
        item.mat.emissive.setHSL(hue, 0.72, 0.58);
      }
      item.mat.emissiveIntensity = intensity;
    }
  }

  return { group, update, setDistanceCull, ctx, nightEmissives, landmarks, heroBounds, getLandmarkAt };
}

// ============================================================================
// PHASE-9 SPATIAL-ZONE HERO LANDMARK MEGA-BATCHER (362 -> <= 38 Meshes!)
//   - 5 balanced Manhattan spatial Z-zones for tight frustum & shadow culling
//   - Packs all repeating procedural facade maps into 3 shared WebGL2 DataArrayTextures
//     (hardware SRGB8_ALPHA8, RepeatWrapping, trilinear mipmaps & anisotropy)
//   - Preserves 100% of imperfect glass, weathered stone & patina metal shader optics
//     and individual landmark night emissive curves via per-vertex attributes
//   - Preserves 100% triangle-exact click inspector raycasting for all 89 landmarks!
// ============================================================================

const HERO_MEGA_ZONE_DEFS = [
  { name: "HeroZone_0a_FiDi_CivicBridge", minZ: 2200, maxZ: 3650 },
  { name: "HeroZone_0b_FiDi_WTC_Liberty", minZ: 3650, maxZ: Infinity },
  { name: "HeroZone_1a_Chelsea_Flatiron", minZ: -150, maxZ: 950 },
  { name: "HeroZone_1b_SoHo_Village", minZ: 950, maxZ: 2200 },
  { name: "HeroZone_2a_MidtownWest_HudsonYards", minZ: -850, maxZ: -150 },
  { name: "HeroZone_2b_MidtownCenter_Bryant", minZ: -850, maxZ: -150 },
  { name: "HeroZone_2c_MidtownEast_GrandCentral", minZ: -850, maxZ: -150 },
  { name: "HeroZone_3_MidtownNorth_CPS", minZ: -1850, maxZ: -850 },
  { name: "HeroZone_4_UES_UWS_Uptown", minZ: -Infinity, maxZ: -1850 },
];

function getHeroMegaZoneIndex(z, x = 0) {
  if (z >= 3650) return 1;
  if (z >= 2200) return 0;
  if (z >= 950) return 3;
  if (z >= -150) return 2;
  if (z >= -850) {
    if (x < -450) return 4;
    if (x > 550) return 6;
    return 5;
  }
  if (z >= -1850) return 7;
  return 8;
}

const MEGA_COMMON_FRAG_HELPERS = /* glsl */ `
float lmHashInt(vec2 id) {
  vec2 q = floor(id + 0.5);
  vec3 p3 = fract(vec3(q.x, q.y, q.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float lmSmoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = lmHashInt(i);
  float b = lmHashInt(i + vec2(1.0, 0.0));
  float c = lmHashInt(i + vec2(0.0, 1.0));
  float d = lmHashInt(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

function packDataArrayTexture(texList, width, height, colorSpace, anisotropy, layer0Rgba) {
  const hasDom = typeof document !== "undefined" && typeof document.createElement === "function";
  const w = hasDom ? width : 2;
  const h = hasDom ? height : 2;
  const depth = texList.length + 1;
  const layerBytes = w * h * 4;
  const data = new Uint8Array(layerBytes * depth);

  // Layer 0: guaranteed valid neutral fallback for untextured vertices
  for (let p = 0; p < layerBytes; p += 4) {
    data[p] = layer0Rgba[0];
    data[p + 1] = layer0Rgba[1];
    data[p + 2] = layer0Rgba[2];
    data[p + 3] = layer0Rgba[3];
  }

  let scratchCanvas = null;
  let scratchCtx = null;
  if (hasDom && texList.length > 0) {
    scratchCanvas = document.createElement("canvas");
    scratchCanvas.width = w;
    scratchCanvas.height = h;
    scratchCtx = scratchCanvas.getContext("2d", { willReadFrequently: true });
  }

  const rowBytes = w * 4;
  for (let idx = 0; idx < texList.length; idx++) {
    const tex = texList[idx];
    const dstLayerOff = (idx + 1) * layerBytes;
    const img = tex?.image;
    if (hasDom && scratchCtx && img && typeof img.width === "number" && img.width > 0) {
      if (img.data && img.data.length >= 4) {
        // DataTexture fallback inside browser
        const r = img.data[0], g = img.data[1], b = img.data[2], a = img.data[3];
        for (let p = 0; p < layerBytes; p += 4) {
          data[dstLayerOff + p] = r;
          data[dstLayerOff + p + 1] = g;
          data[dstLayerOff + p + 2] = b;
          data[dstLayerOff + p + 3] = a;
        }
      } else {
        scratchCtx.clearRect(0, 0, w, h);
        scratchCtx.drawImage(img, 0, 0, w, h);
        const src = scratchCtx.getImageData(0, 0, w, h).data;
        // Vertical Y-flip so v=0 matches CanvasTexture bottom (DataArrayTexture has flipY=false!)
        for (let y = 0; y < h; y++) {
          const srcOff = (h - 1 - y) * rowBytes;
          data.set(src.subarray(srcOff, srcOff + rowBytes), dstLayerOff + y * rowBytes);
        }
      }
    } else if (img && img.data && img.data.length >= 4) {
      const r = img.data[0], g = img.data[1], b = img.data[2], a = img.data[3];
      for (let p = 0; p < layerBytes; p += 4) {
        data[dstLayerOff + p] = r;
        data[dstLayerOff + p + 1] = g;
        data[dstLayerOff + p + 2] = b;
        data[dstLayerOff + p + 3] = a;
      }
    } else {
      for (let p = 0; p < layerBytes; p += 4) {
        data[dstLayerOff + p] = layer0Rgba[0];
        data[dstLayerOff + p + 1] = layer0Rgba[1];
        data[dstLayerOff + p + 2] = layer0Rgba[2];
        data[dstLayerOff + p + 3] = layer0Rgba[3];
      }
    }
  }

  if (scratchCanvas) {
    scratchCanvas.width = 0;
    scratchCanvas.height = 0;
  }

  const arrTex = new THREE.DataArrayTexture(data, w, h, depth);
  arrTex.format = THREE.RGBAFormat;
  arrTex.type = THREE.UnsignedByteType;
  arrTex.colorSpace = colorSpace;
  arrTex.wrapS = THREE.RepeatWrapping;
  arrTex.wrapT = THREE.RepeatWrapping;
  arrTex.generateMipmaps = true;
  arrTex.minFilter = THREE.LinearMipmapLinearFilter;
  arrTex.magFilter = THREE.LinearFilter;
  arrTex.anisotropy = anisotropy;
  arrTex.needsUpdate = true;
  return arrTex;
}

function createMegaStoneMaterial(diffArr, emArr, pbrArr, nightUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.0,
    vertexColors: true,
  });

  mat.customProgramCacheKey = () => "nyc-landmark-mega-stone-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFacadeDiffArray = { value: diffArr };
    shader.uniforms.uFacadeEmArray = { value: emArr };
    shader.uniforms.uFacadePbrArray = { value: pbrArr };
    shader.uniforms.uNightFactor = nightUniforms.uNightFactor;
    shader.uniforms.uNightOnlyFactor = nightUniforms.uNightOnlyFactor;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec2 aLmUv;
        attribute vec3 aLmLocalPos;
        attribute vec3 aLmLocalNrm;
        attribute vec4 aPbrParams;
        attribute vec4 aStoneExtra;
        attribute vec3 aEmissiveCol;
        attribute vec2 aEmCurve;
        attribute vec2 aTexLayer;
        varying vec3 vLmWorldPos;
        varying vec3 vLmWorldNrm;
        varying vec3 vLmLocalPos;
        varying vec3 vLmLocalNrm;
        varying vec4 vPbrParams;
        varying vec4 vStoneExtra;
        varying vec3 vEmissiveCol;
        varying vec2 vEmCurve;
        varying vec4 vUvLayer;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 lmWp = modelMatrix * vec4(transformed, 1.0);
        vLmWorldPos = lmWp.xyz;
        vLmWorldNrm = normalize(mat3(modelMatrix) * objectNormal);
        vLmLocalPos = aLmLocalPos;
        vLmLocalNrm = aLmLocalNrm;
        vPbrParams = aPbrParams;
        vStoneExtra = aStoneExtra;
        vEmissiveCol = aEmissiveCol;
        vEmCurve = aEmCurve;
        vUvLayer = vec4(aLmUv, aTexLayer);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform highp sampler2DArray uFacadeDiffArray;
        uniform highp sampler2DArray uFacadeEmArray;
        uniform highp sampler2DArray uFacadePbrArray;
        uniform float uNightFactor;
        uniform float uNightOnlyFactor;
        varying vec3 vLmWorldPos;
        varying vec3 vLmWorldNrm;
        varying vec3 vLmLocalPos;
        varying vec3 vLmLocalNrm;
        varying vec4 vPbrParams;
        varying vec4 vStoneExtra;
        varying vec3 vEmissiveCol;
        varying vec2 vEmCurve;
        varying vec4 vUvLayer;
        ${MEGA_COMMON_FRAG_HELPERS}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float lmDiffLayer = floor(vUvLayer.z + 0.5);
        float lmPbrLayer = floor(vUvLayer.w + 0.5);
        float lmHasDiff = step(0.5, lmDiffLayer);
        float lmHasPbr = step(0.5, lmPbrLayer);
        vec3 lmTexDiff = texture(uFacadeDiffArray, vec3(vUvLayer.xy, max(0.0, lmDiffLayer))).rgb;
        vec3 lmTexEm = texture(uFacadeEmArray, vec3(vUvLayer.xy, max(0.0, lmDiffLayer))).rgb;
        vec4 lmTexPbr = texture(uFacadePbrArray, vec3(vUvLayer.xy, max(0.0, lmPbrLayer)));
        diffuseColor.rgb *= mix(vec3(1.0), lmTexDiff, lmHasDiff);`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        roughnessFactor = vPbrParams.x * mix(1.0, lmTexPbr.g, lmHasPbr);
        metalnessFactor = vPbrParams.y * mix(1.0, lmTexPbr.b, lmHasPbr);

        vec3 lmStFw3 = min(fwidth(vLmLocalPos), vec3(25.0));
        vec3 lmStNw = normalize(vLmWorldNrm);
        vec3 lmStNl = normalize(vLmLocalNrm);
        float lmStDist = length(cameraPosition - vLmWorldPos);

        vec2 lmStPos;
        vec2 lmStFw;
        vec3 lmStAn = abs(lmStNl);
        if (lmStAn.y > 0.75) {
          lmStPos = vLmLocalPos.xz;
          lmStFw = lmStFw3.xz;
        } else if (lmStAn.x >= lmStAn.z) {
          lmStPos = vLmLocalPos.zy;
          lmStFw = lmStFw3.zy;
        } else {
          lmStPos = vLmLocalPos.xy;
          lmStFw = lmStFw3.xy;
        }

        float lmIsStone = step(-0.5, vPbrParams.z);
        float lmStoneMaskDiff = mix(1.0, smoothstep(0.18, 0.42, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), lmHasDiff);
        float lmStoneMask = mix(lmStoneMaskDiff, smoothstep(0.18, 0.34, roughnessFactor), lmHasPbr) * lmIsStone;

        vec3 lmBrightExcess = max(diffuseColor.rgb - vec3(0.48), vec3(0.0));
        diffuseColor.rgb -= lmBrightExcess * 0.44 * lmStoneMask;

        vec2 lmStoneNrm = vec2(0.0);
        float lmW = clamp(vPbrParams.z, 0.0, 1.5) * lmStoneMask;
        vec2 lmBlkSize = max(vStoneExtra.xy, vec2(0.25, 0.15));

        if (lmW > 0.005) {
          float lmStSeed = floor(vPbrParams.w + 0.5);
          float lmBlkFade = (1.0 - smoothstep(95.0, 340.0, lmStDist)) * (1.0 - smoothstep(0.16, 0.52, max(lmStFw.x / lmBlkSize.x, lmStFw.y / lmBlkSize.y)));

          float lmRow = lmStPos.y / lmBlkSize.y;
          float lmRowId = floor(lmRow);
          float lmCol = (lmStPos.x + mod(lmRowId, 2.0) * lmBlkSize.x * 0.5) / lmBlkSize.x;
          float lmColId = floor(lmCol);
          float lmBlkH = lmHashInt(vec2(lmColId + lmStSeed * 13.0, lmRowId + lmStSeed * 29.0));
          float lmBlkH2 = lmHashInt(vec2(lmColId * 2.0 + lmStSeed * 31.0, lmRowId + lmStSeed * 7.0));

          vec2 lmBlkUv = vec2(fract(lmCol), fract(lmRow));
          vec2 lmBlkFw = max(lmStFw / lmBlkSize * 1.15, vec2(0.003));
          float lmJointY = 1.0 - smoothstep(max(0.0, 0.036 - lmBlkFw.y), 0.036 + lmBlkFw.y, min(lmBlkUv.y, 1.0 - lmBlkUv.y));
          float lmJointX = 1.0 - smoothstep(max(0.0, 0.022 - lmBlkFw.x), 0.022 + lmBlkFw.x, min(lmBlkUv.x, 1.0 - lmBlkUv.x));
          float lmMortar = clamp(lmJointY + lmJointX * 0.78, 0.0, 1.0) * lmBlkFade;

          vec3 lmMineralTint = mix(vec3(0.955, 0.945, 0.930), vec3(1.045, 1.032, 1.010), lmBlkH);
          diffuseColor.rgb *= mix(vec3(1.0), lmMineralTint, lmBlkFade * 0.78 * min(1.0, lmW + 0.25));
          diffuseColor.rgb *= mix(1.0, 0.80, lmMortar * 0.72 * min(1.0, lmW + 0.15));

          float lmWallMask = 1.0 - smoothstep(0.55, 0.85, abs(lmStNw.y));
          float lmStreakFade = 1.0 - smoothstep(320.0, 1150.0, lmStDist);
          float lmS1 = lmSmoothNoise(vec2(lmStPos.x * 0.52 + lmStSeed * 0.37, lmStPos.y * 0.062));
          float lmS2 = lmSmoothNoise(vec2(lmStPos.x * 1.85 + lmStSeed * 1.13, lmStPos.y * 0.145 + 7.3));
          float lmSillBand = 0.55 + 0.45 * pow(max(1.0 - fract(lmStPos.y / 3.75), 1e-5), 1.85);
          float lmStreak = smoothstep(0.46, 0.88, lmS1 * 0.62 + lmS2 * 0.38) * lmSillBand * lmWallMask * lmStreakFade;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.77, 0.75), lmStreak * 0.48 * lmW);

          float lmSplash = (1.0 - smoothstep(0.0, 4.5, max(0.0, vLmLocalPos.y))) * lmWallMask;
          diffuseColor.rgb *= mix(1.0, 0.88, lmSplash * 0.65 * lmW);

          roughnessFactor = clamp(
            roughnessFactor + (lmBlkH2 - 0.5) * 0.08 * lmBlkFade + lmMortar * 0.10 + lmStreak * 0.07 * lmW,
            0.22,
            0.98
          );

          float lmCourseSlope = sin(lmBlkUv.y * 6.2831853) * exp(-min(lmBlkUv.y, 1.0 - lmBlkUv.y) * 9.0);
          lmStoneNrm = vec2(
            (lmBlkH - 0.5) * 0.03 * lmBlkFade,
            lmCourseSlope * 0.12 * lmBlkFade * lmWallMask * min(1.0, lmW + 0.2)
          );
        }`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if ((abs(lmStoneNrm.x) + abs(lmStoneNrm.y)) > 1e-4) {
          float lmSHLen = length(lmStNw.xz);
          vec3 lmSTw = (lmSHLen > 1e-4) ? vec3(lmStNw.z / lmSHLen, 0.0, -lmStNw.x / lmSHLen) : vec3(1.0, 0.0, 0.0);
          vec3 lmSBw = normalize(cross(lmStNw, lmSTw));
          vec3 lmSTv = normalize((viewMatrix * vec4(lmSTw, 0.0)).xyz);
          vec3 lmSBv = normalize((viewMatrix * vec4(lmSBw, 0.0)).xyz);
          normal = normalize(normal + lmSTv * lmStoneNrm.x + lmSBv * lmStoneNrm.y);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float lmEmN = (vEmCurve.y < 0.0) ? (-vEmCurve.y * uNightOnlyFactor) : (vEmCurve.y * uNightFactor);
        float lmEmInt = vEmCurve.x + lmEmN;
        totalEmissiveRadiance = vEmissiveCol * lmEmInt * mix(vec3(1.0), lmTexEm, lmHasDiff);`
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
        #if defined( RE_IndirectDiffuse )
          iblIrradiance *= vStoneExtra.z;
        #endif
        #if defined( RE_IndirectSpecular )
          radiance *= vStoneExtra.z;
        #endif`
      );
  };
  return mat;
}

function createMegaMetalMaterial(nightUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.0,
    vertexColors: true,
  });

  mat.customProgramCacheKey = () => "nyc-landmark-mega-metal-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNightFactor = nightUniforms.uNightFactor;
    shader.uniforms.uNightOnlyFactor = nightUniforms.uNightOnlyFactor;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 aLmLocalPos;
        attribute vec3 aLmLocalNrm;
        attribute vec4 aPbrParams;
        attribute vec4 aPatinaCol;
        attribute vec3 aEmissiveCol;
        attribute vec2 aEmCurve;
        varying vec3 vLmWorldPos;
        varying vec3 vLmWorldNrm;
        varying vec3 vLmLocalPos;
        varying vec3 vLmLocalNrm;
        varying vec4 vPbrParams;
        varying vec4 vPatinaCol;
        varying vec3 vEmissiveCol;
        varying vec2 vEmCurve;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 lmWp = modelMatrix * vec4(transformed, 1.0);
        vLmWorldPos = lmWp.xyz;
        vLmWorldNrm = normalize(mat3(modelMatrix) * objectNormal);
        vLmLocalPos = aLmLocalPos;
        vLmLocalNrm = aLmLocalNrm;
        vPbrParams = aPbrParams;
        vPatinaCol = aPatinaCol;
        vEmissiveCol = aEmissiveCol;
        vEmCurve = aEmCurve;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uNightFactor;
        uniform float uNightOnlyFactor;
        varying vec3 vLmWorldPos;
        varying vec3 vLmWorldNrm;
        varying vec3 vLmLocalPos;
        varying vec3 vLmLocalNrm;
        varying vec4 vPbrParams;
        varying vec4 vPatinaCol;
        varying vec3 vEmissiveCol;
        varying vec2 vEmCurve;
        ${MEGA_COMMON_FRAG_HELPERS}`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        roughnessFactor = vPbrParams.x;
        metalnessFactor = vPbrParams.y;

        vec3 lmMFw3 = min(fwidth(vLmLocalPos), vec3(25.0));
        vec3 lmMNw = normalize(vLmWorldNrm);
        vec3 lmMNl = normalize(vLmLocalNrm);
        float lmMDist = length(cameraPosition - vLmWorldPos);

        vec2 lmMPos;
        vec2 lmMFw;
        vec3 lmMAn = abs(lmMNl);
        if (lmMAn.y > 0.75) {
          lmMPos = vLmLocalPos.xz;
          lmMFw = lmMFw3.xz;
        } else if (lmMAn.x >= lmMAn.z) {
          lmMPos = vLmLocalPos.zy;
          lmMFw = lmMFw3.zy;
        } else {
          lmMPos = vLmLocalPos.xy;
          lmMFw = lmMFw3.xy;
        }

        float lmMSeed = floor(vPbrParams.w + 0.5);
        float lmBrushFade = (1.0 - smoothstep(110.0, 420.0, lmMDist)) * (1.0 - smoothstep(0.18, 0.55, max(lmMFw.x, lmMFw.y)));

        vec2 lmPanelId = floor(lmMPos / 2.6);
        float lmPanelH = lmHashInt(lmPanelId + vec2(lmMSeed * 17.0, lmMSeed * 41.0));
        float lmBrush = lmSmoothNoise(vec2(lmMPos.x * 1.4 + lmMSeed * 0.5, lmMPos.y * 14.0));
        diffuseColor.rgb *= mix(1.0, 0.94 + 0.11 * lmPanelH, lmBrushFade * 0.65);
        roughnessFactor = clamp(roughnessFactor + (lmBrush - 0.5) * 0.08 * lmBrushFade + (lmPanelH - 0.5) * 0.05 * lmBrushFade, 0.08, 0.94);

        vec2 lmMetalNrm = vec2((lmBrush - 0.5) * 0.045 * lmBrushFade, (lmPanelH - 0.5) * 0.02 * lmBrushFade);

        if (vPbrParams.z > 0.002) {
          float lmPatFade = 1.0 - smoothstep(450.0, 1600.0, lmMDist);
          float lmP1 = lmSmoothNoise(vec2(lmMPos.x * 0.42 + lmMSeed * 0.31, lmMPos.y * 0.16));
          float lmP2 = lmSmoothNoise(vec2(lmMPos.x * 1.35 + 11.7, lmMPos.y * 0.52 + lmMSeed * 0.71));
          float lmUpBias = smoothstep(-0.15, 0.80, lmMNw.y);
          float lmPatField = clamp((lmP1 * 0.62 + lmP2 * 0.38) * 0.85 + lmUpBias * 0.32, 0.0, 1.0);
          float lmPatMask = smoothstep(0.18, 0.78, lmPatField) * clamp(vPbrParams.z, 0.0, 1.0) * (0.55 + 0.45 * lmPatFade);

          diffuseColor.rgb = mix(diffuseColor.rgb, vPatinaCol.rgb * (0.88 + 0.24 * lmP2), lmPatMask * 0.72);
          roughnessFactor = mix(roughnessFactor, 0.68, lmPatMask * 0.70);
          metalnessFactor = mix(metalnessFactor, 0.18, lmPatMask * 0.68);
        }`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if ((abs(lmMetalNrm.x) + abs(lmMetalNrm.y)) > 1e-4) {
          float lmMHLen = length(lmMNw.xz);
          vec3 lmMTw = (lmMHLen > 1e-4) ? vec3(lmMNw.z / lmMHLen, 0.0, -lmMNw.x / lmMHLen) : vec3(1.0, 0.0, 0.0);
          vec3 lmMBw = normalize(cross(lmMNw, lmMTw));
          vec3 lmMTv = normalize((viewMatrix * vec4(lmMTw, 0.0)).xyz);
          vec3 lmMBv = normalize((viewMatrix * vec4(lmMBw, 0.0)).xyz);
          normal = normalize(normal + lmMTv * lmMetalNrm.x + lmMBv * lmMetalNrm.y);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float lmEmN = (vEmCurve.y < 0.0) ? (-vEmCurve.y * uNightOnlyFactor) : (vEmCurve.y * uNightFactor);
        totalEmissiveRadiance = vEmissiveCol * (vEmCurve.x + lmEmN);`
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
        #if defined( RE_IndirectDiffuse )
          iblIrradiance *= vPatinaCol.a;
        #endif
        #if defined( RE_IndirectSpecular )
          radiance *= vPatinaCol.a;
        #endif`
      );
  };
  return mat;
}

function createMegaGlassMaterial(diffArr, emArr, pbrArr, nightUniforms) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.0,
    vertexColors: true,
  });

  mat.customProgramCacheKey = () => "nyc-landmark-mega-glass-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFacadeDiffArray = { value: diffArr };
    shader.uniforms.uFacadeEmArray = { value: emArr };
    shader.uniforms.uFacadePbrArray = { value: pbrArr };
    shader.uniforms.uNightFactor = nightUniforms.uNightFactor;
    shader.uniforms.uNightOnlyFactor = nightUniforms.uNightOnlyFactor;

    // Pack varyings tightly (9 custom varyings + 4 built-in = 13 <= 15 WebGL2 floor!)
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec2 aLmUv;
        attribute vec3 aLmLocalPos;
        attribute vec3 aLmLocalNrm;
        attribute vec4 aPbrParams;
        attribute vec4 aGlassPane;
        attribute vec3 aEmissiveCol;
        attribute vec4 aEmSeedEnv;
        attribute vec2 aTexLayer;
        varying vec3 vLmWorldPos;
        varying vec3 vLmWorldNrm;
        varying vec3 vLmLocalPos;
        varying vec3 vLmLocalNrm;
        varying vec4 vPbrParams;
        varying vec4 vGlassPane;
        varying vec3 vEmissiveCol;
        varying vec4 vEmSeedEnv;
        varying vec4 vUvLayer;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 lmWp = modelMatrix * vec4(transformed, 1.0);
        vLmWorldPos = lmWp.xyz;
        vLmWorldNrm = normalize(mat3(modelMatrix) * objectNormal);
        vLmLocalPos = aLmLocalPos;
        vLmLocalNrm = aLmLocalNrm;
        vPbrParams = aPbrParams;
        vGlassPane = aGlassPane;
        vEmissiveCol = aEmissiveCol;
        vEmSeedEnv = aEmSeedEnv;
        vUvLayer = vec4(aLmUv, aTexLayer);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform highp sampler2DArray uFacadeDiffArray;
        uniform highp sampler2DArray uFacadeEmArray;
        uniform highp sampler2DArray uFacadePbrArray;
        uniform float uNightFactor;
        uniform float uNightOnlyFactor;
        varying vec3 vLmWorldPos;
        varying vec3 vLmWorldNrm;
        varying vec3 vLmLocalPos;
        varying vec3 vLmLocalNrm;
        varying vec4 vPbrParams;
        varying vec4 vGlassPane;
        varying vec3 vEmissiveCol;
        varying vec4 vEmSeedEnv;
        varying vec4 vUvLayer;
        ${MEGA_COMMON_FRAG_HELPERS}`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float lmDiffLayer = floor(vUvLayer.z + 0.5);
        float lmPbrLayer = floor(vUvLayer.w + 0.5);
        float lmHasDiff = step(0.5, lmDiffLayer);
        float lmHasPbr = step(0.5, lmPbrLayer);
        vec3 lmTexDiff = texture(uFacadeDiffArray, vec3(vUvLayer.xy, max(0.0, lmDiffLayer))).rgb;
        vec3 lmTexEm = texture(uFacadeEmArray, vec3(vUvLayer.xy, max(0.0, lmDiffLayer))).rgb;
        vec4 lmTexPbr = texture(uFacadePbrArray, vec3(vUvLayer.xy, max(0.0, lmPbrLayer)));
        diffuseColor.rgb *= mix(vec3(1.0), lmTexDiff, lmHasDiff);`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        roughnessFactor = vPbrParams.x * mix(1.0, lmTexPbr.g, lmHasPbr);
        metalnessFactor = vPbrParams.y * mix(1.0, lmTexPbr.b, lmHasPbr);

        vec3 lmPosFw = min(fwidth(vLmLocalPos), vec3(25.0));
        vec2 lmMapFw = min(fwidth(vUvLayer.xy), vec2(25.0));

        vec3 lmNw = normalize(vLmWorldNrm);
        vec3 lmNl = normalize(vLmLocalNrm);
        float lmCamDist = length(cameraPosition - vLmWorldPos);

        vec2 lmMetricPos;
        vec2 lmMetricFw;
        if (lmHasDiff > 0.5 && vGlassPane.z > 0.01) {
          lmMetricPos = vUvLayer.xy * vGlassPane.zw;
          lmMetricFw = lmMapFw * vGlassPane.zw;
        } else {
          vec3 an = abs(lmNl);
          if (an.y > 0.78) {
            lmMetricPos = vLmLocalPos.xz;
            lmMetricFw = lmPosFw.xz;
          } else if (an.x >= an.z) {
            lmMetricPos = vLmLocalPos.zy;
            lmMetricFw = lmPosFw.zy;
          } else {
            lmMetricPos = vLmLocalPos.xy;
            lmMetricFw = lmPosFw.xy;
          }
        }

        vec2 lmSafePane = max(vGlassPane.xy, vec2(0.4));
        vec2 lmPaneCoord = lmMetricPos / lmSafePane;
        vec2 lmPaneFw = max((lmMetricFw / lmSafePane) * 1.15, vec2(0.002));
        float lmMaxFw = max(lmPaneFw.x, lmPaneFw.y);

        float lmIsGlass = step(-0.5, vPbrParams.z);
        float lmGlassMask = mix(1.0, 1.0 - smoothstep(0.16, 0.23, roughnessFactor), lmHasPbr) * lmIsGlass;

        float lmOpticsFade = (1.0 - smoothstep(0.24, 0.72, lmMaxFw)) * (1.0 - smoothstep(550.0, 1850.0, lmCamDist));
        float lmEdgeFade = (1.0 - smoothstep(0.08, 0.34, lmMaxFw)) * (1.0 - smoothstep(180.0, 620.0, lmCamDist));

        vec2 lmPaneDelta = vec2(0.0);
        vec3 lmIridSpec = vec3(0.0);
        float lmIridFactor = 0.0;
        float lmSilMask = 0.0;

        if (lmGlassMask > 0.005) {
          vec2 lmPaneId = floor(lmPaneCoord);
          vec2 lmPaneUv = fract(lmPaneCoord);
          float lmSeedBase = floor(vEmSeedEnv.z + 0.5);

          float lmH1 = lmHashInt(lmPaneId + vec2(lmSeedBase * 37.0 + 3.0, lmSeedBase * 17.0 + 11.0));
          float lmH2 = lmHashInt(lmPaneId + vec2(lmSeedBase * 83.0 + 29.0, lmSeedBase * 53.0 + 7.0));
          float lmH3 = lmHashInt(lmPaneId + vec2(lmSeedBase * 131.0 + 47.0, lmSeedBase * 29.0 + 19.0));

          vec2 lmTilt = (vec2(lmH1, lmH2) - 0.5) * 0.044;
          float lmPillowSign = mix(-0.082, 0.098, lmH3);
          vec2 lmPillow = (lmPaneUv - 0.5) * lmPillowSign * (0.68 + 0.64 * lmH1);
          float lmRwPhase = lmPaneUv.y * (22.0 + 14.0 * lmH2) + lmH1 * 6.2831853;
          vec2 lmRoller = vec2(
            sin(lmPaneUv.x * 12.56637 + lmH2 * 6.2831853) * 0.0085,
            cos(lmRwPhase) * (0.022 + 0.018 * lmH3)
          );
          lmPaneDelta = (lmTilt + lmPillow + lmRoller) * vPbrParams.z * lmOpticsFade * lmGlassMask;

          vec3 lmBatchTint = mix(
            mix(vec3(0.942, 1.035, 0.985), vec3(0.938, 0.990, 1.062), lmH1),
            vec3(1.048, 1.004, 0.948),
            lmH2 * 0.42
          );
          float lmIsRepair = step(0.978, lmH3) * step(0.10, lmH1);
          vec3 lmRepairTint = mix(vec3(0.86, 1.05, 1.11), vec3(1.08, 1.02, 0.92), step(0.5, lmH2));
          vec3 lmPaneTint = mix(lmBatchTint, lmRepairTint, lmIsRepair);
          diffuseColor.rgb *= mix(vec3(1.0), lmPaneTint, lmOpticsFade * lmGlassMask);

          float lmEdgeX = min(lmPaneUv.x, 1.0 - lmPaneUv.x);
          float lmEdgeY = min(lmPaneUv.y, 1.0 - lmPaneUv.y);
          float lmSilW = 0.018;
          float lmSpcW = 0.032;
          float lmSilX = 1.0 - smoothstep(max(0.0, lmSilW - lmPaneFw.x), lmSilW + lmPaneFw.x, lmEdgeX);
          float lmSilY = 1.0 - smoothstep(max(0.0, lmSilW * 0.72 - lmPaneFw.y), lmSilW * 0.72 + lmPaneFw.y, lmEdgeY);
          float lmSilicone = clamp(lmSilX + lmSilY, 0.0, 1.0) * lmEdgeFade * lmGlassMask;
          lmSilMask = lmSilicone;

          float lmSpcX = (1.0 - smoothstep(max(0.0, lmSpcW - lmPaneFw.x), lmSpcW + lmPaneFw.x, lmEdgeX)) * (1.0 - lmSilX);
          float lmSpcY = (1.0 - smoothstep(max(0.0, lmSpcW * 0.78 - lmPaneFw.y), lmSpcW * 0.78 + lmPaneFw.y, lmEdgeY)) * (1.0 - lmSilY);
          float lmSpacer = clamp(lmSpcX + lmSpcY, 0.0, 1.0) * lmEdgeFade * lmGlassMask;

          float lmSillZone = pow(max(1.0 - smoothstep(0.0, 0.28, lmPaneUv.y), 1e-5), 1.6);
          float lmCornerProx = pow(max(1.0 - smoothstep(0.0, 0.24, lmEdgeX), 1e-5), 1.5);
          float lmDripNoise = lmSmoothNoise(vec2(lmPaneCoord.x * 4.5 + lmSeedBase, lmPaneCoord.y * 0.85));
          float lmDustMask = clamp((lmSillZone * (0.45 + 0.55 * lmCornerProx) + lmCornerProx * 0.22) * (0.65 + 0.55 * lmDripNoise), 0.0, 1.0)
                           * lmOpticsFade * lmGlassMask * (1.0 - lmIsRepair * 0.75);

          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.92, 0.89), lmDustMask * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.50, 0.54), lmSpacer * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.052, 0.062), lmSilicone * 0.88);

          float lmBaseR = roughnessFactor + (lmH3 - 0.5) * 0.026 * lmOpticsFade * lmGlassMask - lmIsRepair * 0.018 * lmOpticsFade * lmGlassMask;
          lmBaseR = mix(lmBaseR, min(0.32, lmBaseR + 0.16), lmDustMask);
          lmBaseR = mix(lmBaseR, 0.28, lmSpacer * 0.65);
          roughnessFactor = clamp(mix(lmBaseR, 0.62, lmSilicone), 0.035, 0.96);

          float lmBaseM = metalnessFactor + lmIsRepair * 0.04 * lmOpticsFade * lmGlassMask;
          lmBaseM = mix(lmBaseM, 0.72, lmSpacer * 0.55);
          metalnessFactor = clamp(mix(lmBaseM, 0.08, lmSilicone), 0.0, 1.0);

          vec3 lmVw = normalize(cameraPosition - vLmWorldPos);
          float lmHLen = length(lmNw.xz);
          vec3 lmTw = (lmHLen > 1e-4) ? vec3(lmNw.z / lmHLen, 0.0, -lmNw.x / lmHLen) : vec3(1.0, 0.0, 0.0);
          vec3 lmBw = normalize(cross(lmNw, lmTw));
          vec3 lmNpaneW = normalize(lmNw + lmTw * lmPaneDelta.x + lmBw * lmPaneDelta.y);
          float lmNdotV = clamp(dot(lmNpaneW, lmVw), 0.0, 1.0);
          float lmGraze = pow(max(1.0 - smoothstep(0.0, 0.38, lmNdotV), 1e-5), 1.65);
          float lmFilmPhase = (1.0 - lmNdotV) * 6.4 + lmH1 * 2.2 + lmPaneUv.y * 0.9 + sin(lmRwPhase) * 0.35;
          vec3 lmIridWave = 0.5 + 0.5 * cos(lmFilmPhase + vec3(0.0, 2.094395, 4.188790));
          lmIridSpec = mix(vec3(0.24, 0.86, 0.94), vec3(0.84, 0.34, 0.90), lmIridWave.r) * (0.68 + 0.32 * lmIridWave.g);
          lmIridFactor = lmGraze * vPbrParams.w * lmGlassMask * (1.0 - lmSilicone) * (1.0 - lmDustMask * 0.6) * (0.45 + 0.55 * lmOpticsFade);
        }`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if ((abs(lmPaneDelta.x) + abs(lmPaneDelta.y)) > 1e-4) {
          float lmHLenN = length(lmNw.xz);
          vec3 lmTwN = (lmHLenN > 1e-4) ? vec3(lmNw.z / lmHLenN, 0.0, -lmNw.x / lmHLenN) : vec3(1.0, 0.0, 0.0);
          vec3 lmBwN = normalize(cross(lmNw, lmTwN));
          vec3 lmTv = normalize((viewMatrix * vec4(lmTwN, 0.0)).xyz);
          vec3 lmBv = normalize((viewMatrix * vec4(lmBwN, 0.0)).xyz);
          normal = normalize(normal + lmTv * lmPaneDelta.x + lmBv * lmPaneDelta.y);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float lmEmN = (vEmSeedEnv.y < 0.0) ? (-vEmSeedEnv.y * uNightOnlyFactor) : (vEmSeedEnv.y * uNightFactor);
        float lmEmInt = vEmSeedEnv.x + lmEmN;
        totalEmissiveRadiance = vEmissiveCol * lmEmInt * mix(vec3(1.0), lmTexEm, lmHasDiff);
        if (lmSilMask > 0.01) {
          totalEmissiveRadiance *= (1.0 - lmSilMask * 0.72);
        }`
      )
      .replace(
        "#include <lights_fragment_maps>",
        `#include <lights_fragment_maps>
        #if defined( RE_IndirectDiffuse )
          iblIrradiance *= vEmSeedEnv.w;
        #endif
        #if defined( RE_IndirectSpecular )
          radiance *= vEmSeedEnv.w;
        #endif`
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        if (lmIridFactor > 0.002) {
          reflectedLight.indirectSpecular *= mix(vec3(1.0), vec3(0.86) + lmIridSpec * 0.58, lmIridFactor);
          reflectedLight.directSpecular += reflectedLight.directSpecular * lmIridSpec * lmIridFactor * 0.45;
        }`
      );
  };
  return mat;
}

function attachHeroTriangleRaycast(mesh, triHeroRanges) {
  mesh.userData._triHeroRanges = triHeroRanges;
  mesh.raycast = function raycastMergedHeroZone(raycaster, intersects) {
    const startLen = intersects.length;
    THREE.Mesh.prototype.raycast.call(this, raycaster, intersects);
    const ranges = this.userData._triHeroRanges;
    if (!ranges || ranges.length === 0) return;
    for (let i = startLen; i < intersects.length; i++) {
      const hit = intersects[i];
      const fi = hit.faceIndex;
      if (fi === undefined || fi === null) continue;
      let lo = 0;
      let hi = ranges.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (fi < ranges[mid].endTri) hi = mid;
        else lo = mid + 1;
      }
      hit.object = ranges[lo].proxy;
    }
  };
}

function computeLandmarkBldgSeed(posX, posZ) {
  const sx = Math.floor(posX * 0.2);
  const sz = Math.floor(posZ * 0.2);
  const s = Math.sin(sx * 12.9898 + sz * 78.233) * 43758.5453;
  return (s - Math.floor(s)) * 255.0;
}

function megaBatchHeroLandmarksByZone(rootGroup, nightEmissives, maxAnisoCap = 8) {
  rootGroup.updateMatrixWorld(true);

  const nightByMat = new Map();
  for (let i = 0; i < nightEmissives.length; i++) {
    nightByMat.set(nightEmissives[i].mat, nightEmissives[i]);
  }

  // 1. Preserve ALL 89+ Hero Landmark metadata & raycast proxies BEFORE detaching any child meshes!
  const landmarks = [];
  const heroBounds = [];
  const proxyByGroup = new Map();
  let streetDetailsGroup = null;
  const origChildren = rootGroup.children.slice();
  const tmpBox = new THREE.Box3();

  for (let i = 0; i < origChildren.length; i++) {
    const ch = origChildren[i];
    if (ch.name === "Hero_Landmark_Street_Details") {
      streetDetailsGroup = ch;
      continue;
    }
    const bc = ch.userData?.boundsCenter
      ? { x: ch.userData.boundsCenter.x, z: ch.userData.boundsCenter.z }
      : { x: ch.position.x, z: ch.position.z };
    const br = typeof ch.userData?.boundsRadius === "number" ? ch.userData.boundsRadius : 0;
    tmpBox.setFromObject(ch);
    const meta = {
      name: ch.name || "",
      heroBin: ch.userData?.heroBin ?? 0,
      heroName: ch.userData?.heroName || "",
      boundsCenter: bc,
      boundsRadius: br,
      bbox: tmpBox.isEmpty()
        ? null
        : {
            minX: tmpBox.min.x,
            minY: tmpBox.min.y,
            minZ: tmpBox.min.z,
            maxX: tmpBox.max.x,
            maxY: tmpBox.max.y,
            maxZ: tmpBox.max.z,
          },
    };
    landmarks.push(meta);
    heroBounds.push(meta);
    proxyByGroup.set(ch, {
      isObject3D: true,
      name: meta.name,
      userData: {
        heroBin: meta.heroBin,
        heroName: meta.heroName,
        boundsCenter: meta.boundsCenter,
        boundsRadius: meta.boundsRadius,
      },
      parent: null,
    });
  }

  function getLandmarkAt(x, z, maxPad = 18.0) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < heroBounds.length; i++) {
      const h = heroBounds[i];
      const dx = x - h.boundsCenter.x;
      const dz = z - h.boundsCenter.z;
      const dist = Math.hypot(dx, dz);
      const r = Math.max(h.boundsRadius, 12.0);
      if (dist <= r + maxPad) {
        const score = dist / r;
        if (score < bestScore) {
          bestScore = score;
          best = h;
        }
      }
    }
    return best;
  }

  // 2. Partition meshes into 5 balanced Manhattan Z-zones, keeping dynamic/special meshes untouched
  const zoneBuckets = HERO_MEGA_ZONE_DEFS.map((def) => ({
    name: def.name,
    sumX: 0,
    sumZ: 0,
    weight: 0,
    stoneCast: [],
    stoneNoShadow: [],
    metalCast: [],
    metalNoShadow: [],
    glassCast: [],
    glassNoShadow: [],
    retained: [], // { landmarkGroup, mesh }
  }));

  const retainedMats = new Set();
  const retainedTextures = new Set();
  const consumedMats = new Set();
  const consumedTextures = new Set();

  if (streetDetailsGroup) {
    streetDetailsGroup.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      retainedMats.add(o.material);
      if (o.material.map) retainedTextures.add(o.material.map);
      if (o.material.emissiveMap) retainedTextures.add(o.material.emissiveMap);
      if (o.material.roughnessMap) retainedTextures.add(o.material.roughnessMap);
      if (o.material.metalnessMap) retainedTextures.add(o.material.metalnessMap);
    });
  }

  // Global unique texture layer maps (1-indexed; layer 0 = neutral fallback!)
  const diffPairIndex = new Map(); // key -> 1-based layer
  const diffTexList = [];
  const emTexList = [];
  const pbrTexIndex = new Map();
  const pbrTexList = [];
  let nextTexId = 1;
  const texUid = new WeakMap();
  function getTexId(t) {
    if (!t) return 0;
    let id = texUid.get(t);
    if (!id) {
      id = nextTexId++;
      texUid.set(t, id);
    }
    return id;
  }
  function registerDiffEmLayer(mapTex, emTex) {
    if (!mapTex && !emTex) return 0;
    const key = `${getTexId(mapTex)}:${getTexId(emTex)}`;
    let layer = diffPairIndex.get(key);
    if (!layer) {
      diffTexList.push(mapTex || null);
      emTexList.push(emTex || null);
      layer = diffTexList.length; // 1-based
      diffPairIndex.set(key, layer);
    }
    if (mapTex) consumedTextures.add(mapTex);
    if (emTex) consumedTextures.add(emTex);
    return layer;
  }
  function registerPbrLayer(pbrTex) {
    if (!pbrTex) return 0;
    let layer = pbrTexIndex.get(pbrTex);
    if (!layer) {
      pbrTexList.push(pbrTex);
      layer = pbrTexList.length; // 1-based
      pbrTexIndex.set(pbrTex, layer);
    }
    consumedTextures.add(pbrTex);
    return layer;
  }

  function isRetainedSpecialMesh(obj) {
    if (obj.isInstancedMesh || obj.isSprite || obj.isPoints || obj.isLine) return true;
    const m = obj.material;
    if (!m || !m.isMeshStandardMaterial) return true;
    if (m.transparent || m.side !== THREE.FrontSide) return true;
    const ne = nightByMat.get(m);
    if (ne && (ne.pulse || ne.colorCycle)) return true;
    if (m.map && (m.map.wrapS !== THREE.RepeatWrapping || m.map.wrapT !== THREE.RepeatWrapping)) return true;
    if (m.emissiveMap && (m.emissiveMap.wrapS !== THREE.RepeatWrapping || m.emissiveMap.wrapT !== THREE.RepeatWrapping)) return true;
    if (m.roughnessMap && m.metalnessMap && m.roughnessMap !== m.metalnessMap) return true;
    return false;
  }

  for (let i = 0; i < origChildren.length; i++) {
    const ch = origChildren[i];
    if (ch === streetDetailsGroup) continue;
    tmpBox.setFromObject(ch);
    let bCx, bCz;
    if (!tmpBox.isEmpty()) {
      bCx = 0.5 * (tmpBox.min.x + tmpBox.max.x);
      bCz = 0.5 * (tmpBox.min.z + tmpBox.max.z);
    } else {
      const bc = ch.userData?.boundsCenter || ch.position;
      bCx = bc.x;
      bCz = bc.z;
    }
    const zi = getHeroMegaZoneIndex(bCz, bCx);
    const zb = zoneBuckets[zi];
    const proxy = proxyByGroup.get(ch);
    const bldgSeed = computeLandmarkBldgSeed(ch.position.x, ch.position.z);

    zb.sumX += bCx;
    zb.sumZ += bCz;
    zb.weight += 1;

    ch.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const m = obj.material;
      if (isRetainedSpecialMesh(obj)) {
        zb.retained.push({ landmarkGroup: ch, mesh: obj });
        retainedMats.add(m);
        if (m.map) retainedTextures.add(m.map);
        if (m.emissiveMap) retainedTextures.add(m.emissiveMap);
        if (m.roughnessMap) retainedTextures.add(m.roughnessMap);
        if (m.metalnessMap) retainedTextures.add(m.metalnessMap);
        return;
      }

      consumedMats.add(m);
      const sk = typeof m.customProgramCacheKey === "function" ? m.customProgramCacheKey() : "";
      const isStone = sk === "nyc-landmark-weathered-stone-v1";
      const isMetal = sk === "nyc-landmark-patina-metal-v1";
      const isGlass = sk === "nyc-landmark-imperfect-glass-v1";

      const diffLayer = registerDiffEmLayer(m.map, m.emissiveMap);
      const pbrLayer = registerPbrLayer(m.roughnessMap || m.metalnessMap);

      const entry = {
        mesh: obj,
        mat: m,
        ne: nightByMat.get(m) || null,
        proxy,
        bldgSeed,
        diffLayer,
        pbrLayer,
        kind: isStone ? "stone" : isMetal ? "metal" : isGlass ? "glass" : "std",
      };

      const cast = !!obj.castShadow;
      if (isStone) {
        (cast ? zb.stoneCast : zb.stoneNoShadow).push(entry);
      } else if (isMetal) {
        (cast ? zb.metalCast : zb.metalNoShadow).push(entry);
      } else if (isGlass) {
        (cast ? zb.glassCast : zb.glassNoShadow).push(entry);
      } else {
        // Pure MeshStandardMaterial (foliage/hedges -> stone bucket w/ weathering=-1; water/glow signs -> glass bucket w/ rollerWave=-1)
        const matteStd = m.roughness >= 0.5 && m.metalness < 0.2 && !entry.ne;
        if (matteStd) {
          (cast ? zb.stoneCast : zb.stoneNoShadow).push(entry);
        } else {
          (cast ? zb.glassCast : zb.glassNoShadow).push(entry);
        }
      }
    });
  }

  // 3. Pack shared WebGL2 DataArrayTextures & create the 3 shared Mega materials
  const diffArrayTex = packDataArrayTexture(diffTexList, 512, 1024, THREE.SRGBColorSpace, Math.min(8, maxAnisoCap), [255, 255, 255, 255]);
  const emArrayTex = packDataArrayTexture(emTexList, 256, 512, THREE.SRGBColorSpace, Math.min(4, maxAnisoCap), [255, 255, 255, 255]);
  const pbrArrayTex = packDataArrayTexture(pbrTexList, 256, 512, THREE.NoColorSpace, Math.min(4, maxAnisoCap), [0, 255, 255, 255]);

  const megaNightUniforms = {
    uNightFactor: { value: 0.0 },
    uNightOnlyFactor: { value: 0.0 },
  };
  const megaStoneMat = createMegaStoneMaterial(diffArrayTex, emArrayTex, pbrArrayTex, megaNightUniforms);
  const megaMetalMat = createMegaMetalMaterial(megaNightUniforms);
  const megaGlassMat = createMegaGlassMaterial(diffArrayTex, emArrayTex, pbrArrayTex, megaNightUniforms);

  // Release consumed source CanvasTextures that are not shared with any retained mesh
  for (const tex of consumedTextures) {
    if (retainedTextures.has(tex)) continue;
    const img = tex.image;
    tex.dispose();
    if (img && typeof img.getContext === "function") {
      img.width = 0;
      img.height = 0;
    }
  }

  // Helper to bake normalized non-indexed geometry for one mega-bucket
  const relMat = new THREE.Matrix4();
  const nrmMat3 = new THREE.Matrix3();
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  function buildMegaBucketMesh(entries, bucketKind, invZoneMat, castShadow, meshName) {
    if (entries.length === 0) return null;
    const geos = [];
    const triHeroRanges = [];
    let triCursor = 0;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const srcMesh = e.mesh;
      const m = e.mat;
      const ne = e.ne;
      const g = srcMesh.geometry.index ? srcMesh.geometry.toNonIndexed() : srcMesh.geometry.clone();
      if (!g.getAttribute("normal")) g.computeVertexNormals();

      const posAttr = g.getAttribute("position");
      const nrmAttr = g.getAttribute("normal");
      const vCount = posAttr.count;
      if (vCount < 3) {
        g.dispose();
        continue;
      }

      // Preserve exact landmark-local position & normal BEFORE transforming into zone-local space!
      const localPosArr = new Float32Array(vCount * 3);
      localPosArr.set(posAttr.array.subarray(0, vCount * 3));
      const localNrmArr = new Float32Array(vCount * 3);
      localNrmArr.set(nrmAttr.array.subarray(0, vCount * 3));

      // Transform position & normal into zone-local space
      relMat.multiplyMatrices(invZoneMat, srcMesh.matrixWorld);
      nrmMat3.getNormalMatrix(relMat);
      for (let v = 0; v < vCount; v++) {
        tmpV.fromBufferAttribute(posAttr, v).applyMatrix4(relMat);
        posAttr.setXYZ(v, tmpV.x, tmpV.y, tmpV.z);
        tmpN.fromBufferAttribute(nrmAttr, v).applyMatrix3(nrmMat3).normalize();
        nrmAttr.setXYZ(v, tmpN.x, tmpN.y, tmpN.z);
      }

      // Bake linear mat.color * existing vertex color
      const srcCol = g.getAttribute("color");
      const colArr = new Float32Array(vCount * 3);
      const mr = m.color.r, mg = m.color.g, mb = m.color.b;
      if (srcCol && m.vertexColors) {
        for (let v = 0; v < vCount; v++) {
          colArr[v * 3] = mr * srcCol.getX(v);
          colArr[v * 3 + 1] = mg * srcCol.getY(v);
          colArr[v * 3 + 2] = mb * srcCol.getZ(v);
        }
      } else {
        for (let v = 0; v < vCount; v++) {
          colArr[v * 3] = mr;
          colArr[v * 3 + 1] = mg;
          colArr[v * 3 + 2] = mb;
        }
      }

      // Emissive color & curve (negative baseIntensity signals nightOnly)
      const emR = m.emissive ? m.emissive.r : 0;
      const emG = m.emissive ? m.emissive.g : 0;
      const emB = m.emissive ? m.emissive.b : 0;
      const dayBase = ne ? (ne.dayBase || 0) : (m.emissiveIntensity || 0);
      const rawBaseInt = ne ? (ne.baseIntensity || 0) : 0;
      const encBaseInt = ne && ne.nightOnly ? -Math.abs(rawBaseInt) : Math.abs(rawBaseInt);
      const emColArr = new Float32Array(vCount * 3);
      for (let v = 0; v < vCount; v++) {
        emColArr[v * 3] = emR;
        emColArr[v * 3 + 1] = emG;
        emColArr[v * 3 + 2] = emB;
      }

      const outGeo = new THREE.BufferGeometry();
      outGeo.setAttribute("position", posAttr);
      outGeo.setAttribute("normal", nrmAttr);
      outGeo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
      outGeo.setAttribute("aLmLocalPos", new THREE.BufferAttribute(localPosArr, 3));
      outGeo.setAttribute("aLmLocalNrm", new THREE.BufferAttribute(localNrmArr, 3));
      outGeo.setAttribute("aEmissiveCol", new THREE.BufferAttribute(emColArr, 3));

      const u = m.userData?.uniforms || null;
      const envScale = Number.isFinite(m.envMapIntensity) ? m.envMapIntensity : 1.0;

      if (bucketKind === "stone") {
        const repX = m.map ? m.map.repeat.x : 1;
        const repY = m.map ? m.map.repeat.y : 1;
        const srcUv = g.getAttribute("uv");
        const uvArr = new Float32Array(vCount * 2);
        if (srcUv) {
          for (let v = 0; v < vCount; v++) {
            uvArr[v * 2] = srcUv.getX(v) * repX;
            uvArr[v * 2 + 1] = srcUv.getY(v) * repY;
          }
        }
        const weather = e.kind === "stone" ? (u?.uWeathering?.value ?? 0.6) : -1.0;
        const seedComb = Math.floor(e.bldgSeed + 0.5) + Math.floor((u?.uSeed?.value ?? 0) * 19.0 + 0.5);
        const bw = u?.uBlockSize?.value?.x ?? 1.65;
        const bh = u?.uBlockSize?.value?.y ?? 0.64;

        const pbrArr = new Float32Array(vCount * 4);
        const extArr = new Float32Array(vCount * 4);
        const emCurveArr = new Float32Array(vCount * 2);
        const texLayerArr = new Float32Array(vCount * 2);
        for (let v = 0; v < vCount; v++) {
          const o4 = v * 4;
          const o2 = v * 2;
          pbrArr[o4] = m.roughness;
          pbrArr[o4 + 1] = m.metalness;
          pbrArr[o4 + 2] = weather;
          pbrArr[o4 + 3] = seedComb;
          extArr[o4] = bw;
          extArr[o4 + 1] = bh;
          extArr[o4 + 2] = envScale;
          extArr[o4 + 3] = 0;
          emCurveArr[o2] = dayBase;
          emCurveArr[o2 + 1] = encBaseInt;
          texLayerArr[o2] = e.diffLayer;
          texLayerArr[o2 + 1] = e.pbrLayer;
        }
        outGeo.setAttribute("aLmUv", new THREE.BufferAttribute(uvArr, 2));
        outGeo.setAttribute("aPbrParams", new THREE.BufferAttribute(pbrArr, 4));
        outGeo.setAttribute("aStoneExtra", new THREE.BufferAttribute(extArr, 4));
        outGeo.setAttribute("aEmCurve", new THREE.BufferAttribute(emCurveArr, 2));
        outGeo.setAttribute("aTexLayer", new THREE.BufferAttribute(texLayerArr, 2));
      } else if (bucketKind === "metal") {
        const patina = u?.uPatina?.value ?? 0.0;
        const patCol = u?.uPatinaColor?.value;
        const pr = patCol ? patCol.r : 0.31;
        const pg = patCol ? patCol.g : 0.59;
        const pb = patCol ? patCol.b : 0.51;
        const seedComb = Math.floor(e.bldgSeed + 0.5) + Math.floor((u?.uSeed?.value ?? 0) * 23.0 + 0.5);

        const pbrArr = new Float32Array(vCount * 4);
        const patArr = new Float32Array(vCount * 4);
        const emCurveArr = new Float32Array(vCount * 2);
        for (let v = 0; v < vCount; v++) {
          const o4 = v * 4;
          const o2 = v * 2;
          pbrArr[o4] = m.roughness;
          pbrArr[o4 + 1] = m.metalness;
          pbrArr[o4 + 2] = patina;
          pbrArr[o4 + 3] = seedComb;
          patArr[o4] = pr;
          patArr[o4 + 1] = pg;
          patArr[o4 + 2] = pb;
          patArr[o4 + 3] = envScale;
          emCurveArr[o2] = dayBase;
          emCurveArr[o2 + 1] = encBaseInt;
        }
        outGeo.setAttribute("aPbrParams", new THREE.BufferAttribute(pbrArr, 4));
        outGeo.setAttribute("aPatinaCol", new THREE.BufferAttribute(patArr, 4));
        outGeo.setAttribute("aEmCurve", new THREE.BufferAttribute(emCurveArr, 2));
      } else {
        // Glass (or reflective/glowing standard material with rollerWave = -1)
        const repX = m.map ? m.map.repeat.x : 1;
        const repY = m.map ? m.map.repeat.y : 1;
        const srcUv = g.getAttribute("uv");
        const uvArr = new Float32Array(vCount * 2);
        if (srcUv) {
          for (let v = 0; v < vCount; v++) {
            uvArr[v * 2] = srcUv.getX(v) * repX;
            uvArr[v * 2 + 1] = srcUv.getY(v) * repY;
          }
        }
        const rollerWave = e.kind === "glass" ? (u?.uRollerWave?.value ?? 1.0) : -1.0;
        const irid = e.kind === "glass" ? (u?.uIridescence?.value ?? 0.35) : 0.0;
        const pw = u?.uPaneSize?.value?.x ?? 2.4;
        const ph = u?.uPaneSize?.value?.y ?? 3.8;
        const mtx = u?.uMetricTile?.value?.x ?? 0.0;
        const mty = u?.uMetricTile?.value?.y ?? 0.0;
        const seedComb = Math.floor(e.bldgSeed + 0.5) + Math.floor((u?.uSeed?.value ?? 0) * 17.0 + 0.5);

        const pbrArr = new Float32Array(vCount * 4);
        const paneArr = new Float32Array(vCount * 4);
        const emSeedEnvArr = new Float32Array(vCount * 4);
        const texLayerArr = new Float32Array(vCount * 2);
        for (let v = 0; v < vCount; v++) {
          const o4 = v * 4;
          const o2 = v * 2;
          pbrArr[o4] = m.roughness;
          pbrArr[o4 + 1] = m.metalness;
          pbrArr[o4 + 2] = rollerWave;
          pbrArr[o4 + 3] = irid;
          paneArr[o4] = pw;
          paneArr[o4 + 1] = ph;
          paneArr[o4 + 2] = mtx;
          paneArr[o4 + 3] = mty;
          emSeedEnvArr[o4] = dayBase;
          emSeedEnvArr[o4 + 1] = encBaseInt;
          emSeedEnvArr[o4 + 2] = seedComb;
          emSeedEnvArr[o4 + 3] = envScale;
          texLayerArr[o2] = e.diffLayer;
          texLayerArr[o2 + 1] = e.pbrLayer;
        }
        outGeo.setAttribute("aLmUv", new THREE.BufferAttribute(uvArr, 2));
        outGeo.setAttribute("aPbrParams", new THREE.BufferAttribute(pbrArr, 4));
        outGeo.setAttribute("aGlassPane", new THREE.BufferAttribute(paneArr, 4));
        outGeo.setAttribute("aEmSeedEnv", new THREE.BufferAttribute(emSeedEnvArr, 4));
        outGeo.setAttribute("aTexLayer", new THREE.BufferAttribute(texLayerArr, 2));
      }

      // Remove original unowned temp clone (outGeo took ownership of posAttr & nrmAttr; do not dispose g!)
      geos.push(outGeo);
      triCursor += Math.floor(vCount / 3);
      triHeroRanges.push({ endTri: triCursor, proxy: e.proxy });
    }

    if (geos.length === 0) return null;
    const merged = mergeGeometries(geos, false);
    for (let i = 0; i < geos.length; i++) geos[i].dispose();
    if (!merged) return null;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mat = bucketKind === "stone" ? megaStoneMat : bucketKind === "metal" ? megaMetalMat : megaGlassMat;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = meshName;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    mesh.userData.defaultCastShadow = castShadow;
    attachHeroTriangleRaycast(mesh, triHeroRanges);
    return mesh;
  }

  // 4. Rebuild rootGroup with 5 spatial zones + untouched Hero_Landmark_Street_Details
  const newZoneGroups = [];
  const invZone = new THREE.Matrix4();

  for (let zi = 0; zi < zoneBuckets.length; zi++) {
    const zb = zoneBuckets[zi];
    if (
      zb.stoneCast.length === 0 &&
      zb.stoneNoShadow.length === 0 &&
      zb.metalCast.length === 0 &&
      zb.metalNoShadow.length === 0 &&
      zb.glassCast.length === 0 &&
      zb.glassNoShadow.length === 0 &&
      zb.retained.length === 0
    ) {
      continue;
    }

    const zoneGroup = new THREE.Group();
    zoneGroup.name = zb.name;
    const zCx = zb.weight > 0 ? zb.sumX / zb.weight : 0;
    const zCz = zb.weight > 0 ? zb.sumZ / zb.weight : 0;
    zoneGroup.position.set(zCx, 0, zCz);
    zoneGroup.updateMatrixWorld(true);
    invZone.copy(zoneGroup.matrixWorld).invert();

    const mStoneCast = buildMegaBucketMesh(zb.stoneCast, "stone", invZone, true, `${zb.name}_MegaStone`);
    if (mStoneCast) zoneGroup.add(mStoneCast);
    const mStoneNS = buildMegaBucketMesh(zb.stoneNoShadow, "stone", invZone, false, `${zb.name}_MegaStone_NoShadow`);
    if (mStoneNS) zoneGroup.add(mStoneNS);

    const mMetalCast = buildMegaBucketMesh(zb.metalCast, "metal", invZone, true, `${zb.name}_MegaMetal`);
    if (mMetalCast) zoneGroup.add(mMetalCast);
    const mMetalNS = buildMegaBucketMesh(zb.metalNoShadow, "metal", invZone, false, `${zb.name}_MegaMetal_NoShadow`);
    if (mMetalNS) zoneGroup.add(mMetalNS);

    const mGlassCast = buildMegaBucketMesh(zb.glassCast, "glass", invZone, true, `${zb.name}_MegaGlass`);
    if (mGlassCast) zoneGroup.add(mGlassCast);
    const mGlassNS = buildMegaBucketMesh(zb.glassNoShadow, "glass", invZone, false, `${zb.name}_MegaGlass_NoShadow`);
    if (mGlassNS) zoneGroup.add(mGlassNS);

    // Re-home untouched dynamic/transparent/special-textured meshes preserving exact local coords & userData
    const holderByLandmark = new Map();
    for (let r = 0; r < zb.retained.length; r++) {
      const { landmarkGroup, mesh } = zb.retained[r];
      let holder = holderByLandmark.get(landmarkGroup);
      if (!holder) {
        holder = new THREE.Group();
        holder.name = landmarkGroup.name;
        holder.userData = { ...landmarkGroup.userData };
        holder.position.copy(landmarkGroup.position).sub(zoneGroup.position);
        holder.rotation.copy(landmarkGroup.rotation);
        holder.scale.copy(landmarkGroup.scale);
        holderByLandmark.set(landmarkGroup, holder);
        zoneGroup.add(holder);
      }
      if (mesh.parent) mesh.parent.remove(mesh);
      holder.add(mesh);
    }

    // Exact world-space XZ bounding circle for main.js shadow-frustum culling & playerVehicle lazy wall indexing
    zoneGroup.updateMatrixWorld(true);
    tmpBox.setFromObject(zoneGroup);
    if (!tmpBox.isEmpty()) {
      const cx = 0.5 * (tmpBox.min.x + tmpBox.max.x);
      const cz = 0.5 * (tmpBox.min.z + tmpBox.max.z);
      const rad = 0.5 * Math.hypot(tmpBox.max.x - tmpBox.min.x, tmpBox.max.z - tmpBox.min.z);
      zoneGroup.userData.boundsCenter = { x: cx, z: cz };
      zoneGroup.userData.boundsRadius = rad;
    } else {
      zoneGroup.userData.boundsCenter = { x: zCx, z: zCz };
      zoneGroup.userData.boundsRadius = 0;
    }

    newZoneGroups.push(zoneGroup);
  }

  // 5. Detach and dispose replaced original landmark groups & geometries cleanly
  for (let i = 0; i < origChildren.length; i++) {
    const ch = origChildren[i];
    if (ch === streetDetailsGroup) continue;
    rootGroup.remove(ch);
    ch.traverse((o) => {
      if (o.isMesh && o.geometry) {
        o.geometry.dispose();
      }
    });
  }
  for (const mat of consumedMats) {
    if (!retainedMats.has(mat)) mat.dispose();
  }

  for (let i = 0; i < newZoneGroups.length; i++) {
    rootGroup.add(newZoneGroups[i]);
  }
  rootGroup.userData.landmarks = landmarks;
  rootGroup.userData.heroBounds = heroBounds;

  // 6. Prune nightEmissives in-place to ONLY retained materials (static ones now driven by megaNightUniforms!)
  let writeIdx = 0;
  for (let i = 0; i < nightEmissives.length; i++) {
    const item = nightEmissives[i];
    if (retainedMats.has(item.mat)) {
      nightEmissives[writeIdx++] = item;
    }
  }
  nightEmissives.length = writeIdx;

  function updateMegaNight(nightFactor) {
    const nf = THREE.MathUtils.clamp(nightFactor || 0, 0, 1);
    megaNightUniforms.uNightFactor.value = nf;
    megaNightUniforms.uNightOnlyFactor.value = nf > 0.35 ? (nf - 0.35) / 0.65 : 0.0;
  }

  return { landmarks, heroBounds, getLandmarkAt, updateMegaNight };
}
