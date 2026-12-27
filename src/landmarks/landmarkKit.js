import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { latLonToLocal } from "../geo/projection.js";

// ============================================================================
// AUTHORITATIVE MANHATTAN GRID & SITE ORIENTATION CONSTANTS
// ============================================================================

/** Manhattan Commissioners' Plan street grid runs 28.9° East of True North */
export const GRID_ROT = (-28.9 * Math.PI) / 180;
/** World Trade Center site axis rotation (-16.5°) */
export const WTC_ROT = (-16.5 * Math.PI) / 180;
/** Financial District / Wall Street historic alignment (-38.12°) */
export const FIDI_WALL_ROT = (-38.12 * Math.PI) / 180;
/** Exact raised Manhattan sidewalk elevation above NAVD88 terrain grid (+0.44m) */
export const SIDEWALK_OFFSET = 0.44;

// ============================================================================
// HEADLESS-SAFE CANVAS TEXTURE HELPER
// ============================================================================

function createCanvas2D(w, h) {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (ctx) return { canvas: c, ctx };
  }
  return null;
}

function makeHeadlessFallbackTexture(colorSpace = THREE.SRGBColorSpace, rgba = [210, 210, 210, 255]) {
  const data = new Uint8Array(4 * 4);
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

// ============================================================================
// ENHANCED PROCEDURAL ARCHITECTURAL FACADE & PBR TEXTURE GENERATORS
// ============================================================================

/**
 * Museum-grade procedural 512x1024 architectural facade texture (zero external images!).
 * Supports stone ashlar courses, Art Deco pilasters, arched/pointed windows, steel diagrids,
 * terracotta fins, continuous horizontal ribbon windows, spandrel tints, subtle real-world
 * per-pane glass batch tint variation + ~2% replacement repair panes, and rainwater sill streaks!
 */
export function makeFacadeTexture({
  bg = "#e4dccb",
  win = "#30485e",
  winDeep = "#1d2d3d",
  mullion = "#cfc4b0",
  sill = "#f3ede0",
  lit = "#ffe19e",
  cols = 8,
  rows = 16,
  winW = 0.56,
  winH = 0.62,
  verticalRibs = false,
  horizontalBands = true,
  ribWidth = 0.16,
  isEmissive = false,
  seedOffset = 0,
  // Enhanced Wave-2 architectural grammar options (all backward-compatible!)
  arched = false,           // false | true | "semicircular" | "pointed"
  diagrid = false,          // false | true | { color?, width?, floorsPerModule? }
  terracottaFins = false,   // false | true | { color?, finWidth?, shadowAlpha? }
  horizontalRibbon = false, // false | true (continuous horizontal ribbon glass bands)
  spandrelTint = null,      // optional CSS color string for floor-slab spandrel bands
  glassVariance = 1.0,      // real-world per-pane glass batch tint variance + ~2% replacement panes
  rainStreaks = null,       // rainwater sill runoff streaks (auto-tuned if null)
} = {}) {
  const c2d = createCanvas2D(512, 1024);
  if (!c2d) {
    return makeHeadlessFallbackTexture(
      THREE.SRGBColorSpace,
      isEmissive ? [0, 0, 0, 255] : [200, 210, 220, 255]
    );
  }
  const { canvas: c, ctx } = c2d;

  ctx.fillStyle = isEmissive ? "#000000" : bg;
  ctx.fillRect(0, 0, c.width, c.height);

  const cw = c.width / cols;
  const ch = c.height / rows;
  const effWinW = horizontalRibbon ? 0.96 : winW;
  const effRainStreaks = rainStreaks !== null ? rainStreaks : (horizontalRibbon || diagrid ? 0.22 : 0.55);

  let seed = (4219 + Math.round(seedOffset) * 9973) >>> 0;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (!isEmissive) {
    // 1. Subtle horizontal ashlar stone / cladding course lines & spandrel relief bands
    const subCourses = 3;
    for (let r = 0; r < rows; r++) {
      for (let sc = 0; sc < subCourses; sc++) {
        const cy = r * ch + (sc / subCourses) * ch;
        const shade = (rnd() - 0.5) * 10;
        ctx.fillStyle =
          shade > 0
            ? `rgba(255,252,245,${(shade / 255).toFixed(3)})`
            : `rgba(40,36,30,${(-shade / 255).toFixed(3)})`;
        ctx.fillRect(0, cy, c.width, ch / subCourses);
        ctx.fillStyle = "rgba(45,42,38,0.11)";
        ctx.fillRect(0, cy, c.width, 1.2);
      }
      // Floor spandrel band (optional custom spandrel tint for modern curtain walls!)
      if (horizontalBands || spandrelTint || horizontalRibbon) {
        const bandY = r * ch;
        const bandH = Math.max(4.0, ch * (1 - winH) * (horizontalRibbon ? 0.85 : 0.48));
        if (spandrelTint) {
          ctx.fillStyle = spandrelTint;
          ctx.fillRect(0, bandY, c.width, bandH);
        }
        ctx.fillStyle = "rgba(255,252,246,0.20)";
        ctx.fillRect(0, bandY, c.width, Math.max(1.5, bandH * 0.30));
        ctx.fillStyle = "rgba(28,32,40,0.16)";
        ctx.fillRect(0, bandY + bandH * 0.72, c.width, Math.max(1.5, bandH * 0.28));
      }
    }

    // 2. Sculpted vertical piers / Art Deco pilasters
    if (verticalRibs) {
      const rw = cw * ribWidth;
      for (let x = 0; x < cols; x++) {
        const rx = x * cw;
        ctx.fillStyle = mullion;
        ctx.fillRect(rx, 0, rw, c.height);
        ctx.fillStyle = "rgba(255,253,248,0.34)";
        ctx.fillRect(rx, 0, Math.max(1.5, rw * 0.24), c.height);
        ctx.fillStyle = "rgba(26,30,40,0.24)";
        ctx.fillRect(rx + rw, 0, Math.max(2.0, rw * 0.32), c.height);
      }
    }
  }

  // Helper to clip arched or pointed window openings cleanly
  function beginWindowPath(px, py, w, h, inset = 0) {
    const x0 = px + inset;
    const y0 = py + inset;
    const ww = Math.max(1, w - inset * 2);
    const hh = Math.max(1, h - inset * 2);
    ctx.beginPath();
    if (arched === "pointed") {
      const springY = y0 + hh * 0.36;
      ctx.moveTo(x0, y0 + hh);
      ctx.lineTo(x0, springY);
      ctx.quadraticCurveTo(x0, y0 + hh * 0.12, x0 + ww * 0.5, y0);
      ctx.quadraticCurveTo(x0 + ww, y0 + hh * 0.12, x0 + ww, springY);
      ctx.lineTo(x0 + ww, y0 + hh);
      ctx.closePath();
    } else if (arched) {
      const rArc = Math.min(ww * 0.5, hh * 0.42);
      const springY = y0 + rArc;
      ctx.moveTo(x0, y0 + hh);
      ctx.lineTo(x0, springY);
      ctx.arc(x0 + ww * 0.5, springY, rArc, Math.PI, 0, false);
      ctx.lineTo(x0 + ww, y0 + hh);
      ctx.closePath();
    } else {
      ctx.rect(x0, y0, ww, hh);
    }
  }

  // 3. Recessed architectural windows with mullions, per-pane glass batch variance,
  //    ~2% replacement repair panes, stone sills, and subtle rainwater runoff streaks!
  for (let r = 0; r < rows; r++) {
    const floorOn = rnd() > 0.22;
    const floorWarmth = rnd();
    for (let x = 0; x < cols; x++) {
      const px = x * cw + cw * (1 - effWinW) * 0.5;
      const py = r * ch + ch * (1 - winH) * 0.5;
      const w = cw * effWinW;
      const h = ch * winH;

      // Consume deterministic per-pane RNG identically in diffuse & emissive passes
      const litRoll = rnd();
      const litTone = rnd();
      const skyRoll = rnd();
      const blindRoll = rnd();
      const blindDrop = rnd();
      const batchRoll = rnd();
      const repairRoll = rnd();
      const streakRoll = rnd();

      if (isEmissive) {
        if (floorOn && litRoll > 0.42) {
          ctx.save();
          beginWindowPath(px, py, w, h, 1.4);
          ctx.clip();
          const grad = ctx.createLinearGradient(px, py, px, py + h);
          const colTop = litTone > 0.26 ? (floorWarmth > 0.3 ? lit : "#fff1cc") : "#cfe6ff";
          const colBot = litTone > 0.26 ? "#e0a95c" : "#8ec0e8";
          grad.addColorStop(0, colTop);
          grad.addColorStop(1, colBot);
          ctx.fillStyle = grad;
          ctx.fillRect(px + 1.4, py + 1.4, w - 2.8, h - 2.8);

          // Crisp dark mullions across glowing glass at night
          ctx.fillStyle = "#080c12";
          ctx.fillRect(px + w * 0.48, py, Math.max(1.5, w * 0.05), h);
          if (!horizontalRibbon) {
            ctx.fillRect(px, py + h * 0.48, w, Math.max(1.5, h * 0.05));
          }
          ctx.restore();
        }
      } else {
        // Recessed deep shadow around window opening (top lintel + jamb reveal)
        ctx.save();
        if (arched) {
          beginWindowPath(px - 2.2, py - 2.6, w + 4.4, h + 3.2, 0);
          ctx.fillStyle = "rgba(18,24,34,0.46)";
          ctx.fill();
        } else {
          ctx.fillStyle = "rgba(18,24,34,0.44)";
          ctx.fillRect(px - 2.2, py - 2.6, w + 4.4, h + 3.2);
        }

        beginWindowPath(px, py, w, h, 0);
        ctx.clip();

        // Glass gradient: sunlit sky reflection in upper sash -> deeper interior below
        const g = ctx.createLinearGradient(px, py, px, py + h);
        const skyBoost = 0.24 + skyRoll * 0.16;
        g.addColorStop(0.0, `rgba(176,214,244,${skyBoost.toFixed(2)})`);
        g.addColorStop(0.36, win);
        g.addColorStop(1.0, winDeep);
        ctx.fillStyle = winDeep;
        ctx.fillRect(px, py, w, h);
        ctx.fillStyle = g;
        ctx.fillRect(px, py, w, h);

        // Real-world per-pane float-glass coating batch tint variance + ~2% replacement repair panes!
        if (glassVariance > 0.01) {
          const isRepair = repairRoll > 0.978;
          if (isRepair) {
            // Replacement pane: noticeably cleaner / subtly shifted modern low-E tint
            ctx.fillStyle =
              batchRoll > 0.5
                ? `rgba(145,212,235,${(0.18 * glassVariance).toFixed(3)})`
                : `rgba(128,195,172,${(0.16 * glassVariance).toFixed(3)})`;
            ctx.fillRect(px, py, w, h);
          } else {
            // Subtle architectural glass batch variation (iron-green / cool-blue / subtle bronze-grey)
            const a = (0.045 + Math.abs(batchRoll - 0.5) * 0.09) * glassVariance;
            if (batchRoll < 0.34) {
              ctx.fillStyle = `rgba(100,175,152,${a.toFixed(3)})`;
            } else if (batchRoll < 0.68) {
              ctx.fillStyle = `rgba(118,162,218,${a.toFixed(3)})`;
            } else {
              ctx.fillStyle = `rgba(196,176,148,${(a * 0.85).toFixed(3)})`;
            }
            ctx.fillRect(px, py, w, h);
          }
        }

        // Subtle interior ceiling / blind shading on upper sash
        if (blindRoll > 0.48) {
          ctx.fillStyle = "rgba(235,230,218,0.16)";
          ctx.fillRect(px + 1, py + 1, w - 2, h * (0.18 + blindDrop * 0.18));
        }

        // Crisp sunlit upper-sash reflection glint
        ctx.fillStyle = "rgba(218,238,255,0.22)";
        ctx.fillRect(px + 1, py + 1, w - 2, h * 0.34);

        // Recessed dark window mullions
        ctx.fillStyle = "rgba(16,22,30,0.68)";
        if (!horizontalRibbon) {
          ctx.fillRect(px, py + h * 0.48, w, Math.max(1.8, h * 0.055));
        }
        ctx.fillRect(px + w * 0.48, py, Math.max(1.6, w * 0.05), h);
        ctx.restore();

        // Carved stone arch keystone highlight for arched/Beaux-Arts windows
        if (arched) {
          ctx.fillStyle = sill;
          ctx.fillRect(px + w * 0.5 - 3.0, py - 4.2, 6.0, 5.2);
        }

        // Projecting sunlit stone / metallic sill beneath window
        ctx.fillStyle = sill;
        ctx.fillRect(px - (horizontalRibbon ? 0 : 2.5), py + h + 0.5, w + (horizontalRibbon ? 0 : 5.0), Math.max(2.6, ch * 0.075));
        ctx.fillStyle = "rgba(30,32,38,0.22)";
        ctx.fillRect(px - (horizontalRibbon ? 0 : 2.5), py + h + Math.max(2.6, ch * 0.075), w + (horizontalRibbon ? 0 : 5.0), 1.5);

        // Subtle real-world NYC rainwater sill runoff streaks dripping beneath corners of sills!
        if (effRainStreaks > 0.02 && streakRoll > 0.25) {
          const streakH = ch * (0.20 + streakRoll * 0.24);
          const streakAlpha = (0.06 + streakRoll * 0.08) * effRainStreaks;
          const sg = ctx.createLinearGradient(0, py + h + 3, 0, py + h + 3 + streakH);
          sg.addColorStop(0.0, `rgba(28,30,32,${streakAlpha.toFixed(3)})`);
          sg.addColorStop(1.0, "rgba(28,30,32,0.0)");
          ctx.fillStyle = sg;
          const sw = Math.max(3.0, w * 0.22);
          ctx.fillRect(px - 1.5, py + h + 3, sw, streakH);
          ctx.fillRect(px + w - sw + 1.5, py + h + 3, sw, streakH * 0.85);
        }
      }
    }
  }

  // 4. Optional Terracotta / Limestone Architectural Vertical Fins
  if (terracottaFins) {
    const finCfg = typeof terracottaFins === "object" ? terracottaFins : {};
    const finW = Math.max(2.5, cw * (finCfg.finWidth ?? 0.14));
    const finCol = finCfg.color || mullion;
    for (let x = 0; x < cols; x++) {
      const fx = x * cw;
      if (isEmissive) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(fx, 0, finW, c.height);
      } else {
        ctx.fillStyle = finCol;
        ctx.fillRect(fx, 0, finW, c.height);
        ctx.fillStyle = "rgba(255,252,244,0.38)";
        ctx.fillRect(fx, 0, Math.max(1.5, finW * 0.28), c.height);
        ctx.fillStyle = `rgba(20,24,32,${finCfg.shadowAlpha ?? 0.34})`;
        ctx.fillRect(fx + finW, 0, Math.max(2.5, finW * 0.55), c.height);
      }
    }
  }

  // 5. Optional Structural Steel Diagrid Overlay (masked on emissive too!)
  if (diagrid) {
    const dg = typeof diagrid === "object" ? diagrid : {};
    const floorsPerMod = Math.max(2, dg.floorsPerModule ?? 4);
    const modH = ch * floorsPerMod;
    const modCols = Math.max(1, Math.round(cols / 2));
    const modW = c.width / modCols;
    const lineW = dg.width ?? Math.max(5.5, cw * 0.14);

    ctx.save();
    ctx.lineCap = "square";
    const rowsOfMods = Math.ceil(rows / floorsPerMod);
    for (let mr = -1; mr <= rowsOfMods; mr++) {
      const y0 = mr * modH;
      const y1 = y0 + modH;
      for (let mc = -1; mc <= modCols; mc++) {
        const x0 = mc * modW;
        const x1 = x0 + modW;
        if (isEmissive) {
          ctx.strokeStyle = "#000000";
          ctx.lineWidth = lineW + 1.5;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.moveTo(x1, y0);
          ctx.lineTo(x0, y1);
          ctx.stroke();
        } else {
          // Drop shadow behind diagrid steel
          ctx.strokeStyle = "rgba(16,22,30,0.38)";
          ctx.lineWidth = lineW + 3.5;
          ctx.beginPath();
          ctx.moveTo(x0 + 2, y0 + 2);
          ctx.lineTo(x1 + 2, y1 + 2);
          ctx.moveTo(x1 + 2, y0 + 2);
          ctx.lineTo(x0 + 2, y1 + 2);
          ctx.stroke();

          // Primary metallic diagrid member
          ctx.strokeStyle = dg.color || mullion;
          ctx.lineWidth = lineW;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.moveTo(x1, y0);
          ctx.lineTo(x0, y1);
          ctx.stroke();

          // Sunlit steel chamfer highlight
          ctx.strokeStyle = "rgba(255,255,255,0.28)";
          ctx.lineWidth = Math.max(1.5, lineW * 0.25);
          ctx.beginPath();
          ctx.moveTo(x0 - 1, y0 - 1);
          ctx.lineTo(x1 - 1, y1 - 1);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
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
 * Generates a glTF-2.0-compliant linear metallicRoughness CanvasTexture
 * (Green = roughness, Blue = metalness) matched 1:1 to makeFacadeTexture's grid,
 * so window glass panes reflect the live PMREM sky/clouds crisply while surrounding
 * concrete/terracotta/aluminum stays architecturally accurate (zero extra draw calls!).
 */
export function makeFacadePbrMap({
  cols = 8,
  rows = 16,
  winW = 0.56,
  winH = 0.62,
  matRough = 0.80,
  matMetal = 0.05,
  winRough = 0.10,
  winMetal = 0.58,
  horizontalRibbon = false,
  arched = false,
  diagrid = false,
  terracottaFins = false,
} = {}) {
  const toByte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const c2d = createCanvas2D(256, 512);
  if (!c2d) {
    return makeHeadlessFallbackTexture(THREE.NoColorSpace, [0, toByte(winRough), toByte(winMetal), 255]);
  }
  const { canvas: c, ctx } = c2d;

  const bgG = toByte(matRough);
  const bgB = toByte(matMetal);
  ctx.fillStyle = `rgb(0,${bgG},${bgB})`;
  ctx.fillRect(0, 0, c.width, c.height);

  const cw = c.width / cols;
  const ch = c.height / rows;
  const effWinW = horizontalRibbon ? 0.96 : winW;
  const winG = toByte(winRough);
  const winB = toByte(winMetal);
  ctx.fillStyle = `rgb(0,${winG},${winB})`;

  for (let r = 0; r < rows; r++) {
    for (let x = 0; x < cols; x++) {
      const px = x * cw + cw * (1 - effWinW) * 0.5;
      const py = r * ch + ch * (1 - winH) * 0.5;
      const w = cw * effWinW;
      const h = ch * winH;
      if (arched) {
        ctx.beginPath();
        const rArc = Math.min(w * 0.5, h * 0.42);
        ctx.moveTo(px, py + h);
        ctx.lineTo(px, py + rArc);
        ctx.arc(px + w * 0.5, py + rArc, rArc, Math.PI, 0, false);
        ctx.lineTo(px + w, py + h);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(px, py, w, h);
      }
    }
  }

  if (terracottaFins) {
    const finCfg = typeof terracottaFins === "object" ? terracottaFins : {};
    const finW = Math.max(1.5, cw * (finCfg.finWidth ?? 0.14));
    ctx.fillStyle = `rgb(0,${bgG},${bgB})`;
    for (let x = 0; x < cols; x++) {
      ctx.fillRect(x * cw, 0, finW, c.height);
    }
  }

  if (diagrid) {
    const dg = typeof diagrid === "object" ? diagrid : {};
    const floorsPerMod = Math.max(2, dg.floorsPerModule ?? 4);
    const modH = ch * floorsPerMod;
    const modCols = Math.max(1, Math.round(cols / 2));
    const modW = c.width / modCols;
    ctx.strokeStyle = `rgb(0,${toByte(Math.max(0.24, matRough))},${toByte(Math.max(0.75, matMetal))})`;
    ctx.lineWidth = (dg.width ?? Math.max(5.5, cw * 0.14)) * 0.5;
    const rowsOfMods = Math.ceil(rows / floorsPerMod);
    for (let mr = -1; mr <= rowsOfMods; mr++) {
      const y0 = mr * modH;
      const y1 = y0 + modH;
      for (let mc = -1; mc <= modCols; mc++) {
        const x0 = mc * modW;
        const x1 = x0 + modW;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.moveTo(x1, y0);
        ctx.lineTo(x0, y1);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  return tex;
}

// ============================================================================
// PHOTOREAL REAL-WORLD IMPERFECTION MATERIAL FACTORIES
//   - Zero fwidth() inside branches (0 ANGLE/WebGL warnings!)
//   - Guarded pow(max(x, 1e-5), p) everywhere!
//   - Shared customProgramCacheKey + uniform-driven params (ONLY 3 base programs!)
//   - 0.00% camera-motion flicker & glTF/GLB export-safe!
// ============================================================================

const LM_COMMON_VERTEX_PARS = /* glsl */ `
varying vec3 vLmWorldPos;
varying vec3 vLmWorldNrm;
varying vec3 vLmLocalPos;
varying vec3 vLmLocalNrm;
varying float vLmBldgSeed;
`;

const LM_COMMON_VERTEX_BODY = /* glsl */ `
vec4 lmWp = modelMatrix * vec4(transformed, 1.0);
vLmWorldPos = lmWp.xyz;
vLmWorldNrm = normalize(mat3(modelMatrix) * objectNormal);
vLmLocalPos = transformed;
vLmLocalNrm = normalize(objectNormal);
vLmBldgSeed = fract(sin(dot(floor(modelMatrix[3].xz * 0.2), vec2(12.9898, 78.233))) * 43758.5453) * 255.0;
`;

const LM_COMMON_FRAG_HELPERS = /* glsl */ `
varying vec3 vLmWorldPos;
varying vec3 vLmWorldNrm;
varying vec3 vLmLocalPos;
varying vec3 vLmLocalNrm;
varying float vLmBldgSeed;

// Exact integer cell hash (Dave Hoskins hash12) — 100% immune to GPU +/-1 ULP jitter!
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

function registerNightEmissive(mat, { nightEmissives, baseIntensity, dayBase, nightOnly, pulse, colorCycle }) {
  if (!Array.isArray(nightEmissives)) return;
  if ((baseIntensity ?? 0) <= 0 && (dayBase ?? 0) <= 0 && !pulse && !colorCycle) return;
  const entry = { mat, baseIntensity: baseIntensity ?? 1.0 };
  if (dayBase) entry.dayBase = dayBase;
  if (nightOnly) entry.nightOnly = true;
  if (pulse) entry.pulse = pulse;
  if (colorCycle) entry.colorCycle = true;
  nightEmissives.push(entry);
}

/**
 * Photoreal Real-World Imperfect Curtain-Wall Glass Material Factory.
 * Injects 4 physical NYC curtain-wall glass imperfections per individual pane:
 *   1. Anisotropic tempered-glass roller-wave normal warp & barometric IGU pillowing
 *   2. Per-pane coating batch tint variance + ~2% replacement repair panes
 *   3. Dark structural silicone & aluminum spacer-bar framing + lower-corner micro-dust/runoff roughness
 *   4. Grazing-angle thin-film Low-E birefringence / iridescence sheen (ndotv < 0.38)
 */
export function createImperfectGlassMaterial({
  color = 0xc8e2f6,
  emissive = undefined,
  emissiveIntensity = undefined,
  map = null,
  emissiveMap = null,
  roughnessMap = null,
  metalnessMap = null,
  roughness = 0.06,
  metalness = 0.58,
  envMapIntensity = 1.46,
  paneW = 2.4,
  paneH = 3.8,
  rollerWave = 1.0,
  iridescence = 0.35,
  metricTile = null,
  roofMat = null,
  nightEmissives = null,
  baseIntensity = 1.0,
  dayBase = 0.0,
  nightOnly = false,
  pulse = 0,
  colorCycle = false,
  transparent = false,
  opacity = 1.0,
  depthWrite = true,
  side = THREE.FrontSide,
  seed = 0.0,
  vertexColors = false,
} = {}) {
  const resolvedEmissive =
    emissive !== undefined
      ? emissive instanceof THREE.Color
        ? emissive.clone()
        : new THREE.Color(emissive)
      : emissiveMap
        ? new THREE.Color(0xfff0cc)
        : new THREE.Color(0x000000);

  const matOpts = {
    color,
    emissive: resolvedEmissive,
    emissiveIntensity: emissiveIntensity !== undefined ? emissiveIntensity : dayBase,
    roughness,
    metalness,
    envMapIntensity,
    transparent,
    opacity,
    depthWrite,
    side,
    vertexColors,
  };
  if (map) matOpts.map = map;
  if (emissiveMap) matOpts.emissiveMap = emissiveMap;
  if (roughnessMap) matOpts.roughnessMap = roughnessMap;
  if (metalnessMap) matOpts.metalnessMap = metalnessMap;

  const mat = new THREE.MeshStandardMaterial(matOpts);

  const uniforms = {
    uPaneSize: { value: new THREE.Vector2(Math.max(0.4, paneW), Math.max(0.4, paneH)) },
    uMetricTile: {
      value: new THREE.Vector2(
        Array.isArray(metricTile) ? metricTile[0] : 0.0,
        Array.isArray(metricTile) ? metricTile[1] : 0.0
      ),
    },
    uRollerWave: { value: rollerWave },
    uIridescence: { value: iridescence },
    uSeed: { value: seed },
  };

  mat.customProgramCacheKey = () => "nyc-landmark-imperfect-glass-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPaneSize = uniforms.uPaneSize;
    shader.uniforms.uMetricTile = uniforms.uMetricTile;
    shader.uniforms.uRollerWave = uniforms.uRollerWave;
    shader.uniforms.uIridescence = uniforms.uIridescence;
    shader.uniforms.uSeed = uniforms.uSeed;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${LM_COMMON_VERTEX_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${LM_COMMON_VERTEX_BODY}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec2 uPaneSize;
        uniform vec2 uMetricTile;
        uniform float uRollerWave;
        uniform float uIridescence;
        uniform float uSeed;
        ${LM_COMMON_FRAG_HELPERS}`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        // Unconditional derivatives outside ALL branches -> ZERO WebGL/ANGLE warnings!
        vec3 lmPosFw = min(fwidth(vLmLocalPos), vec3(25.0));
        #ifdef USE_MAP
          vec2 lmMapFw = min(fwidth(vMapUv), vec2(25.0));
        #else
          vec2 lmMapFw = vec2(0.0);
        #endif

        vec3 lmNw = normalize(vLmWorldNrm);
        vec3 lmNl = normalize(vLmLocalNrm);
        float lmCamDist = length(cameraPosition - vLmWorldPos);

        vec2 lmMetricPos;
        vec2 lmMetricFw;
        #ifdef USE_MAP
          if (uMetricTile.x > 0.01) {
            lmMetricPos = vMapUv * uMetricTile;
            lmMetricFw = lmMapFw * uMetricTile;
          } else
        #endif
          {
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

        vec2 lmSafePane = max(uPaneSize, vec2(0.4));
        vec2 lmPaneCoord = lmMetricPos / lmSafePane;
        vec2 lmPaneFw = max((lmMetricFw / lmSafePane) * 1.15, vec2(0.002));
        float lmMaxFw = max(lmPaneFw.x, lmPaneFw.y);

        #ifdef USE_ROUGHNESSMAP
          float lmGlassMask = 1.0 - smoothstep(0.16, 0.23, roughnessFactor);
        #else
          float lmGlassMask = 1.0;
        #endif

        float lmOpticsFade = (1.0 - smoothstep(0.24, 0.72, lmMaxFw)) * (1.0 - smoothstep(550.0, 1850.0, lmCamDist));
        float lmEdgeFade = (1.0 - smoothstep(0.08, 0.34, lmMaxFw)) * (1.0 - smoothstep(180.0, 620.0, lmCamDist));

        vec2 lmPaneDelta = vec2(0.0);
        vec3 lmIridSpec = vec3(0.0);
        float lmIridFactor = 0.0;
        float lmSilMask = 0.0;

        if (lmGlassMask > 0.005) {
          vec2 lmPaneId = floor(lmPaneCoord);
          vec2 lmPaneUv = fract(lmPaneCoord);
          float lmSeedBase = floor(vLmBldgSeed + 0.5) + floor(uSeed * 17.0 + 0.5);

          float lmH1 = lmHashInt(lmPaneId + vec2(lmSeedBase * 37.0 + 3.0, lmSeedBase * 17.0 + 11.0));
          float lmH2 = lmHashInt(lmPaneId + vec2(lmSeedBase * 83.0 + 29.0, lmSeedBase * 53.0 + 7.0));
          float lmH3 = lmHashInt(lmPaneId + vec2(lmSeedBase * 131.0 + 47.0, lmSeedBase * 29.0 + 19.0));

          // 1. Anisotropic Tempered-Glass Roller-Wave Normal Warp & Barometric Pillowing
          vec2 lmTilt = (vec2(lmH1, lmH2) - 0.5) * 0.044;
          float lmPillowSign = mix(-0.082, 0.098, lmH3);
          vec2 lmPillow = (lmPaneUv - 0.5) * lmPillowSign * (0.68 + 0.64 * lmH1);
          float lmRwPhase = lmPaneUv.y * (22.0 + 14.0 * lmH2) + lmH1 * 6.2831853;
          vec2 lmRoller = vec2(
            sin(lmPaneUv.x * 12.56637 + lmH2 * 6.2831853) * 0.0085,
            cos(lmRwPhase) * (0.022 + 0.018 * lmH3)
          );
          lmPaneDelta = (lmTilt + lmPillow + lmRoller) * uRollerWave * lmOpticsFade * lmGlassMask;

          // 2. Per-Pane Coating Batch Tint Variance + ~2% Replacement Repair Panes
          vec3 lmBatchTint = mix(
            mix(vec3(0.942, 1.035, 0.985), vec3(0.938, 0.990, 1.062), lmH1),
            vec3(1.048, 1.004, 0.948),
            lmH2 * 0.42
          );
          float lmIsRepair = step(0.978, lmH3) * step(0.10, lmH1);
          vec3 lmRepairTint = mix(vec3(0.86, 1.05, 1.11), vec3(1.08, 1.02, 0.92), step(0.5, lmH2));
          vec3 lmPaneTint = mix(lmBatchTint, lmRepairTint, lmIsRepair);
          diffuseColor.rgb *= mix(vec3(1.0), lmPaneTint, lmOpticsFade * lmGlassMask);

          // 3. Dark Silicone Gasket & Aluminum Spacer-Bar Edge Framing + Corner Micro-Dust Roughness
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

          // 4. Grazing-Angle Thin-Film Low-E Birefringence / Iridescence Sheen (ndotv < 0.38!)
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
          lmIridFactor = lmGraze * uIridescence * lmGlassMask * (1.0 - lmSilicone) * (1.0 - lmDustMask * 0.6) * (0.45 + 0.55 * lmOpticsFade);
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
        if (lmSilMask > 0.01) {
          totalEmissiveRadiance *= (1.0 - lmSilMask * 0.72);
        }`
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

  mat.userData.uniforms = uniforms;
  if (metricTile) mat.userData.metricTile = metricTile;
  if (roofMat) mat.userData.roofMat = roofMat;

  registerNightEmissive(mat, { nightEmissives, baseIntensity, dayBase, nightOnly, pulse, colorCycle });
  return mat;
}

/**
 * Photoreal NYC Weathered Limestone / Granite / Marble / Terracotta / Brick Material Factory.
 * Adds subtle rainwater sill soot streaks, running-bond ashlar mineral block variation,
 * aged mortar joints, subtle mortar relief, and natural sidewalk-contact splash grounding!
 */
export function createWeatheredStoneMaterial({
  color = 0xebe4d6,
  emissive = 0x000000,
  emissiveIntensity = undefined,
  map = null,
  emissiveMap = null,
  roughnessMap = null,
  metalnessMap = null,
  roughness = 0.78,
  metalness = 0.04,
  envMapIntensity = 0.46,
  weathering = 0.6,
  streakScale = 1.0,
  blockW = 1.65,
  blockH = 0.64,
  metricTile = null,
  roofMat = null,
  nightEmissives = null,
  baseIntensity = 1.0,
  dayBase = 0.0,
  nightOnly = false,
  pulse = 0,
  colorCycle = false,
  seed = 0.0,
  vertexColors = false,
} = {}) {
  const resolvedEmissive =
    emissive instanceof THREE.Color ? emissive.clone() : new THREE.Color(emissive);

  const matOpts = {
    color,
    emissive: resolvedEmissive,
    emissiveIntensity: emissiveIntensity !== undefined ? emissiveIntensity : dayBase,
    roughness,
    metalness,
    envMapIntensity,
    vertexColors,
  };
  if (map) matOpts.map = map;
  if (emissiveMap) matOpts.emissiveMap = emissiveMap;
  if (roughnessMap) matOpts.roughnessMap = roughnessMap;
  if (metalnessMap) matOpts.metalnessMap = metalnessMap;

  const mat = new THREE.MeshStandardMaterial(matOpts);

  const uniforms = {
    uWeathering: { value: weathering },
    uStreakScale: { value: Math.max(0.25, streakScale) },
    uBlockSize: { value: new THREE.Vector2(Math.max(0.25, blockW), Math.max(0.15, blockH)) },
    uSeed: { value: seed },
  };

  mat.customProgramCacheKey = () => "nyc-landmark-weathered-stone-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeathering = uniforms.uWeathering;
    shader.uniforms.uStreakScale = uniforms.uStreakScale;
    shader.uniforms.uBlockSize = uniforms.uBlockSize;
    shader.uniforms.uSeed = uniforms.uSeed;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${LM_COMMON_VERTEX_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${LM_COMMON_VERTEX_BODY}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uWeathering;
        uniform float uStreakScale;
        uniform vec2 uBlockSize;
        uniform float uSeed;
        ${LM_COMMON_FRAG_HELPERS}`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        // Unconditional derivative computation -> ZERO fwidth() inside branches!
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

        // Preserve recessed window glazing cleanly on facade-mapped masonry
        #ifdef USE_ROUGHNESSMAP
          float lmStoneMask = smoothstep(0.18, 0.34, roughnessFactor);
        #elif defined(USE_MAP)
          float lmStoneMask = smoothstep(0.18, 0.42, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
        #else
          float lmStoneMask = 1.0;
        #endif

        // Soft physical stone albedo ceiling (sRGB <= 0.82 -> eliminates chalky travertine/marble whiteout under 4:1 golden sun + AgX!)
        vec3 lmBrightExcess = max(diffuseColor.rgb - vec3(0.48), vec3(0.0));
        diffuseColor.rgb -= lmBrightExcess * 0.44 * lmStoneMask;

        vec2 lmStoneNrm = vec2(0.0);
        float lmW = clamp(uWeathering, 0.0, 1.5) * lmStoneMask;

        if (lmW > 0.005) {
          float lmStSeed = floor(vLmBldgSeed + 0.5) + floor(uSeed * 19.0 + 0.5);
          float lmBlkFade = (1.0 - smoothstep(95.0, 340.0, lmStDist)) * (1.0 - smoothstep(0.16, 0.52, max(lmStFw.x / uBlockSize.x, lmStFw.y / uBlockSize.y)));

          // 1. Running-bond ashlar mineral block tonal variation & aged mortar grooves
          float lmRow = lmStPos.y / uBlockSize.y;
          float lmRowId = floor(lmRow);
          float lmCol = (lmStPos.x + mod(lmRowId, 2.0) * uBlockSize.x * 0.5) / uBlockSize.x;
          float lmColId = floor(lmCol);
          float lmBlkH = lmHashInt(vec2(lmColId + lmStSeed * 13.0, lmRowId + lmStSeed * 29.0));
          float lmBlkH2 = lmHashInt(vec2(lmColId * 2.0 + lmStSeed * 31.0, lmRowId + lmStSeed * 7.0));

          vec2 lmBlkUv = vec2(fract(lmCol), fract(lmRow));
          vec2 lmBlkFw = max(lmStFw / uBlockSize * 1.15, vec2(0.003));
          float lmJointY = 1.0 - smoothstep(max(0.0, 0.036 - lmBlkFw.y), 0.036 + lmBlkFw.y, min(lmBlkUv.y, 1.0 - lmBlkUv.y));
          float lmJointX = 1.0 - smoothstep(max(0.0, 0.022 - lmBlkFw.x), 0.022 + lmBlkFw.x, min(lmBlkUv.x, 1.0 - lmBlkUv.x));
          float lmMortar = clamp(lmJointY + lmJointX * 0.78, 0.0, 1.0) * lmBlkFade;

          vec3 lmMineralTint = mix(vec3(0.955, 0.945, 0.930), vec3(1.045, 1.032, 1.010), lmBlkH);
          diffuseColor.rgb *= mix(vec3(1.0), lmMineralTint, lmBlkFade * 0.78 * min(1.0, lmW + 0.25));
          diffuseColor.rgb *= mix(1.0, 0.80, lmMortar * 0.72 * min(1.0, lmW + 0.15));

          // 2. Real-World NYC Rainwater Sill & Cornice Soot Runoff Streaks
          float lmWallMask = 1.0 - smoothstep(0.55, 0.85, abs(lmStNw.y));
          float lmStreakFade = (1.0 - smoothstep(320.0, 1150.0, lmStDist));
          float lmS1 = lmSmoothNoise(vec2(lmStPos.x * (0.52 / uStreakScale) + lmStSeed * 0.37, lmStPos.y * (0.062 / uStreakScale)));
          float lmS2 = lmSmoothNoise(vec2(lmStPos.x * (1.85 / uStreakScale) + lmStSeed * 1.13, lmStPos.y * (0.145 / uStreakScale) + 7.3));
          float lmSillBand = 0.55 + 0.45 * pow(max(1.0 - fract(lmStPos.y / 3.75), 1e-5), 1.85);
          float lmStreak = smoothstep(0.46, 0.88, lmS1 * 0.62 + lmS2 * 0.38) * lmSillBand * lmWallMask * lmStreakFade;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.77, 0.75), lmStreak * 0.48 * lmW);

          // 3. Natural Sidewalk-Level Splash & Urban Contact Aging (y < 4.5m)
          float lmSplash = (1.0 - smoothstep(0.0, 4.5, max(0.0, vLmLocalPos.y))) * lmWallMask;
          diffuseColor.rgb *= mix(1.0, 0.88, lmSplash * 0.65 * lmW);

          // Roughness modulation (dusty mortar & soot slightly rougher; mineral face variation)
          roughnessFactor = clamp(
            roughnessFactor + (lmBlkH2 - 0.5) * 0.08 * lmBlkFade + lmMortar * 0.10 + lmStreak * 0.07 * lmW,
            0.22,
            0.98
          );

          // Subtle ashlar horizontal course bevel normal relief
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
      );
  };

  mat.userData.uniforms = uniforms;
  if (metricTile) mat.userData.metricTile = metricTile;
  if (roofMat) mat.userData.roofMat = roofMat;

  registerNightEmissive(mat, { nightEmissives, baseIntensity, dayBase, nightOnly, pulse, colorCycle });
  return mat;
}

/**
 * Photoreal NYC Architectural Metal Material Factory.
 * Supports brushed Nirosta stainless steel (patina = 0), dark Miesian/Art Deco bronze,
 * gilded architectural bronze, and weathered NYC verdigris oxidized copper patina (patina > 0)!
 */
export function createPatinaMetalMaterial({
  color = 0xdce4ee,
  emissive = 0x000000,
  emissiveIntensity = undefined,
  roughness = 0.34,
  metalness = 0.78,
  envMapIntensity = 1.18,
  patina = 0.0,
  patinaColor = 0x4f9882,
  brushScale = 1.0,
  nightEmissives = null,
  baseIntensity = 0.0,
  dayBase = 0.0,
  nightOnly = false,
  pulse = 0,
  colorCycle = false,
  seed = 0.0,
  vertexColors = false,
} = {}) {
  const resolvedEmissive =
    emissive instanceof THREE.Color ? emissive.clone() : new THREE.Color(emissive);
  const resolvedPatinaCol =
    patinaColor instanceof THREE.Color ? patinaColor.clone() : new THREE.Color(patinaColor);

  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: resolvedEmissive,
    emissiveIntensity: emissiveIntensity !== undefined ? emissiveIntensity : dayBase,
    roughness,
    metalness,
    envMapIntensity,
    vertexColors,
  });

  const uniforms = {
    uPatina: { value: patina },
    uPatinaColor: { value: resolvedPatinaCol },
    uBrushScale: { value: Math.max(0.25, brushScale) },
    uSeed: { value: seed },
  };

  mat.customProgramCacheKey = () => "nyc-landmark-patina-metal-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPatina = uniforms.uPatina;
    shader.uniforms.uPatinaColor = uniforms.uPatinaColor;
    shader.uniforms.uBrushScale = uniforms.uBrushScale;
    shader.uniforms.uSeed = uniforms.uSeed;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${LM_COMMON_VERTEX_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${LM_COMMON_VERTEX_BODY}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uPatina;
        uniform vec3 uPatinaColor;
        uniform float uBrushScale;
        uniform float uSeed;
        ${LM_COMMON_FRAG_HELPERS}`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        // Unconditional derivatives -> ZERO fwidth() inside branches!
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

        float lmMSeed = floor(vLmBldgSeed + 0.5) + floor(uSeed * 23.0 + 0.5);
        float lmBrushFade = (1.0 - smoothstep(110.0, 420.0, lmMDist)) * (1.0 - smoothstep(0.18, 0.55, max(lmMFw.x, lmMFw.y)));

        // 1. Anisotropic brushed metal grain & architectural cladding panel micro-variation
        vec2 lmPanelId = floor(lmMPos / 2.6);
        float lmPanelH = lmHashInt(lmPanelId + vec2(lmMSeed * 17.0, lmMSeed * 41.0));
        float lmBrush = lmSmoothNoise(vec2(lmMPos.x * (1.4 / uBrushScale) + lmMSeed * 0.5, lmMPos.y * (14.0 / uBrushScale)));
        diffuseColor.rgb *= mix(1.0, 0.94 + 0.11 * lmPanelH, lmBrushFade * 0.65);
        roughnessFactor = clamp(roughnessFactor + (lmBrush - 0.5) * 0.08 * lmBrushFade + (lmPanelH - 0.5) * 0.05 * lmBrushFade, 0.08, 0.94);

        vec2 lmMetalNrm = vec2((lmBrush - 0.5) * 0.045 * lmBrushFade, (lmPanelH - 0.5) * 0.02 * lmBrushFade);

        // 2. Organic rain-streaked Verdigris Copper / Oxidized Bronze Patina
        if (uPatina > 0.002) {
          float lmPatFade = 1.0 - smoothstep(450.0, 1600.0, lmMDist);
          float lmP1 = lmSmoothNoise(vec2(lmMPos.x * 0.42 + lmMSeed * 0.31, lmMPos.y * 0.16));
          float lmP2 = lmSmoothNoise(vec2(lmMPos.x * 1.35 + 11.7, lmMPos.y * 0.52 + lmMSeed * 0.71));
          float lmUpBias = smoothstep(-0.15, 0.80, lmMNw.y);
          float lmPatField = clamp((lmP1 * 0.62 + lmP2 * 0.38) * 0.85 + lmUpBias * 0.32, 0.0, 1.0);
          float lmPatMask = smoothstep(0.18, 0.78, lmPatField) * clamp(uPatina, 0.0, 1.0) * (0.55 + 0.45 * lmPatFade);

          diffuseColor.rgb = mix(diffuseColor.rgb, uPatinaColor * (0.88 + 0.24 * lmP2), lmPatMask * 0.72);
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
      );
  };

  mat.userData.uniforms = uniforms;
  registerNightEmissive(mat, { nightEmissives, baseIntensity, dayBase, nightOnly, pulse, colorCycle });
  return mat;
}

// ============================================================================
// MATERIAL BATCHING & EXACT METRIC TRIPLANAR UV NORMALIZER
// ============================================================================

/**
 * Normalizes a landmark group's child geometries, merges strictly by material,
 * assigns exact 1:1 metric triplanar wall UVs when `mat.userData.metricTile = [tileW, tileH]`
 * is specified (preserving continuous arc-length UVs when `obj.userData.preserveMetricUv` is true!),
 * splits horizontal roof faces (`ny > 0.65`) cleanly to `mat.userData.roofMat`,
 * bakes optional glTF-2.0-safe vertex-color `tintColor` cleanly, and annotates exact world-space
 * `boundsCenter` & `boundsRadius` for dynamic shadow-frustum culling!
 */
export function batchLandmarkByMaterial(landmarkGroup) {
  landmarkGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(landmarkGroup.matrixWorld).invert();
  const buckets = new Map();
  const toRemove = [];

  function pushGeoToBucket(mat, geo, castShadow, tintColor = null) {
    if (!buckets.has(mat)) buckets.set(mat, { items: [], castShadow: false, hasTint: false });
    const b = buckets.get(mat);
    b.items.push({ geo, tintColor });
    if (castShadow) b.castShadow = true;
    if (tintColor !== null && tintColor !== undefined) b.hasTint = true;
  }

  landmarkGroup.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;
    toRemove.push(obj);
    const mat = obj.material;
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(relMat);
    if (!g.getAttribute("normal")) g.computeVertexNormals();

    const metricTile = mat.userData?.metricTile;
    const roofMat = mat.userData?.roofMat;
    const tintColor = obj.userData?.tintColor ?? null;
    const preserveUv = !!obj.userData?.preserveMetricUv && !!g.getAttribute("uv");

    if (metricTile) {
      const [tileW, tileH] = metricTile;
      const pos = g.getAttribute("position");
      const nrm = g.getAttribute("normal");
      const srcUv = preserveUv ? g.getAttribute("uv") : null;
      const vCount = pos.count;

      const wallPos = [];
      const wallNrm = [];
      const wallUv = [];
      const roofPos = [];
      const roofNrm = [];

      const ax = new THREE.Vector3();
      const bx = new THREE.Vector3();
      const cx = new THREE.Vector3();
      const e1 = new THREE.Vector3();
      const e2 = new THREE.Vector3();
      const fn = new THREE.Vector3();

      for (let i = 0; i < vCount; i += 3) {
        ax.fromBufferAttribute(pos, i);
        bx.fromBufferAttribute(pos, i + 1);
        cx.fromBufferAttribute(pos, i + 2);
        e1.subVectors(bx, ax);
        e2.subVectors(cx, ax);
        fn.crossVectors(e1, e2);
        const fLen = fn.length();
        if (fLen < 1e-8) continue;
        fn.divideScalar(fLen);

        if (roofMat && fn.y > 0.65) {
          for (let k = 0; k < 3; k++) {
            const vi = i + k;
            roofPos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
            roofNrm.push(nrm.getX(vi), nrm.getY(vi), nrm.getZ(vi));
          }
        } else {
          const hLen = Math.hypot(fn.x, fn.z);
          const tx = hLen > 1e-4 ? fn.z / hLen : 1;
          const tz = hLen > 1e-4 ? -fn.x / hLen : 0;
          for (let k = 0; k < 3; k++) {
            const vi = i + k;
            const px = pos.getX(vi);
            const py = pos.getY(vi);
            const pz = pos.getZ(vi);
            wallPos.push(px, py, pz);
            wallNrm.push(nrm.getX(vi), nrm.getY(vi), nrm.getZ(vi));
            if (srcUv) {
              wallUv.push(srcUv.getX(vi) / tileW, srcUv.getY(vi) / tileH);
            } else if (Math.abs(fn.y) > 0.72) {
              wallUv.push(0.015, 0.015);
            } else {
              wallUv.push((px * tx + pz * tz) / tileW, py / tileH);
            }
          }
        }
      }

      g.dispose();

      if (wallPos.length > 0) {
        const wg = new THREE.BufferGeometry();
        wg.setAttribute("position", new THREE.Float32BufferAttribute(wallPos, 3));
        wg.setAttribute("normal", new THREE.Float32BufferAttribute(wallNrm, 3));
        wg.setAttribute("uv", new THREE.Float32BufferAttribute(wallUv, 2));
        pushGeoToBucket(mat, wg, obj.castShadow, tintColor);
      }
      if (roofPos.length > 0 && roofMat) {
        const rg = new THREE.BufferGeometry();
        rg.setAttribute("position", new THREE.Float32BufferAttribute(roofPos, 3));
        rg.setAttribute("normal", new THREE.Float32BufferAttribute(roofNrm, 3));
        const roofNeedsUv = !!(roofMat.map || roofMat.emissiveMap || roofMat.roughnessMap || roofMat.metalnessMap);
        if (roofNeedsUv) {
          rg.setAttribute("uv", new THREE.BufferAttribute(new Float32Array((roofPos.length / 3) * 2), 2));
        }
        pushGeoToBucket(roofMat, rg, obj.castShadow, null);
      }
      return;
    }

    // Standard non-metric geometry path: strictly identical attribute layout per bucket
    const keepAttrs = new Set(["position", "normal"]);
    const needsUv = !!(mat.map || mat.emissiveMap || mat.roughnessMap || mat.metalnessMap);
    if (needsUv) keepAttrs.add("uv");
    for (const attrName of Object.keys(g.attributes)) {
      if (!keepAttrs.has(attrName)) g.deleteAttribute(attrName);
    }
    if (needsUv && !g.getAttribute("uv")) {
      const cnt = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
    }
    pushGeoToBucket(mat, g, obj.castShadow, tintColor);
  });

  for (const obj of toRemove) {
    if (obj.parent) obj.parent.remove(obj);
    obj.geometry.dispose();
  }
  for (let i = landmarkGroup.children.length - 1; i >= 0; i--) {
    if (landmarkGroup.children[i].children.length === 0 && !landmarkGroup.children[i].isMesh) {
      landmarkGroup.remove(landmarkGroup.children[i]);
    }
  }

  for (const [mat, b] of buckets.entries()) {
    const needsVertexColors = b.hasTint || !!mat.vertexColors;
    if (needsVertexColors) {
      if (!mat.vertexColors) {
        mat.vertexColors = true;
        mat.needsUpdate = true;
      }
      const baseCol = mat.color;
      for (const item of b.items) {
        const cnt = item.geo.getAttribute("position").count;
        const colArr = new Float32Array(cnt * 3);
        let r = 1.0,
          g = 1.0,
          bl = 1.0;
        if (item.tintColor !== null && item.tintColor !== undefined) {
          const tc = new THREE.Color(item.tintColor);
          r = baseCol.r > 1e-4 ? Math.min(1.0, tc.r / baseCol.r) : tc.r;
          g = baseCol.g > 1e-4 ? Math.min(1.0, tc.g / baseCol.g) : tc.g;
          bl = baseCol.b > 1e-4 ? Math.min(1.0, tc.b / baseCol.b) : tc.b;
        }
        for (let k = 0; k < cnt; k++) {
          colArr[k * 3] = r;
          colArr[k * 3 + 1] = g;
          colArr[k * 3 + 2] = bl;
        }
        item.geo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
      }
    }
    const geos = b.items.map((it) => it.geo);
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) {
      console.warn("[LandmarkKit] Failed to merge material bucket on", landmarkGroup.name);
      continue;
    }
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.defaultCastShadow = b.castShadow;
    mesh.userData.heroBin = landmarkGroup.userData.heroBin;
    mesh.userData.heroName = landmarkGroup.userData.heroName;
    landmarkGroup.add(mesh);
  }

  // Compute exact world-space XZ bounding circle for dynamic shadow-frustum culling
  landmarkGroup.updateMatrixWorld(true);
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (const child of landmarkGroup.children) {
    if (!child.isMesh || !child.geometry) continue;
    const pos = child.geometry.getAttribute("position");
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
  }
  if (minX <= maxX) {
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    let maxR2 = 0;
    for (const child of landmarkGroup.children) {
      if (!child.isMesh || !child.geometry) continue;
      const pos = child.geometry.getAttribute("position");
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
        const dx = v.x - cx;
        const dz = v.z - cz;
        const r2 = dx * dx + dz * dz;
        if (r2 > maxR2) maxR2 = r2;
      }
    }
    landmarkGroup.userData.boundsCenter = { x: cx, z: cz };
    landmarkGroup.userData.boundsRadius = Math.sqrt(maxR2);
  } else {
    landmarkGroup.userData.boundsCenter = { x: landmarkGroup.position.x, z: landmarkGroup.position.z };
    landmarkGroup.userData.boundsRadius = 0;
  }
}

/**
 * Extracts all globally-shared street-detail meshes (`mat.userData.globalDetailBucket === true`)
 * into a single 3-draw-call `Hero_Landmark_Street_Details` group, then batches every landmark
 * inside `rootGroup` cleanly by material.
 */
export function finalizeLandmarkGroup(rootGroup) {
  rootGroup.updateMatrixWorld(true);
  const streetDetails = new THREE.Group();
  streetDetails.name = "Hero_Landmark_Street_Details";
  streetDetails.userData = { heroBin: 0, heroName: "" };

  const globalMoves = [];
  for (const child of rootGroup.children) {
    child.traverse((obj) => {
      if (obj.isMesh && obj.material?.userData?.globalDetailBucket) {
        globalMoves.push(obj);
      }
    });
  }
  for (const obj of globalMoves) {
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    g.applyMatrix4(obj.matrixWorld);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const moved = new THREE.Mesh(g, obj.material);
    moved.castShadow = false;
    moved.receiveShadow = !!obj.material.userData.receiveShadow;
    if (obj.userData?.tintColor !== undefined) {
      moved.userData.tintColor = obj.userData.tintColor;
    }
    streetDetails.add(moved);
    if (obj.parent) obj.parent.remove(obj);
    obj.geometry.dispose();
  }
  if (streetDetails.children.length > 0) {
    rootGroup.add(streetDetails);
  }

  for (const child of rootGroup.children) {
    batchLandmarkByMaterial(child);
  }

  for (const m of streetDetails.children) {
    if (!m.isMesh) continue;
    m.castShadow = false;
    m.receiveShadow = !!m.material?.userData?.receiveShadow;
    if (m.material?.transparent) m.renderOrder = 2;
    m.raycast = () => {};
  }

  return streetDetails;
}

// ============================================================================
// SHARED ARCHITECTURAL GEOMETRY PRIMITIVE HELPERS
// ============================================================================

/** Crisp extruded semicircular arch facing +Z (rotateY for +X/-X facades) */
export function makeSemicircularArchGeo(outerR, innerR, depth) {
  const s = new THREE.Shape();
  s.absarc(0, 0, outerR, 0, Math.PI, false);
  if (innerR > 0.01) {
    s.lineTo(-innerR, 0);
    s.absarc(0, 0, innerR, Math.PI, 0, true);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 16 });
  g.translate(0, 0, -depth * 0.5);
  return g;
}

/** Neo-Gothic pointed arch ring or solid pointed fanlight facing +Z */
export function makePointedArchGeo(halfW, archH, rimThick, depth) {
  const s = new THREE.Shape();
  const ow = halfW + rimThick;
  const oh = archH + rimThick;
  s.moveTo(-ow, 0);
  s.quadraticCurveTo(-ow, oh * 0.62, 0, oh);
  s.quadraticCurveTo(ow, oh * 0.62, ow, 0);
  if (rimThick > 0.01) {
    s.lineTo(halfW, 0);
    s.quadraticCurveTo(halfW, archH * 0.62, 0, archH);
    s.quadraticCurveTo(-halfW, archH * 0.62, -halfW, 0);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 14 });
  g.translate(0, 0, -depth * 0.5);
  return g;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/** Straight structural diagonal strut / framing rib between two local Vector3 (or [x,y,z]) endpoints */
export function addRibStrut(parent, p0, p1, thickA, thickB, mat, castShadow = true, tintColor = null) {
  const v0 = p0 instanceof THREE.Vector3 ? p0 : new THREE.Vector3(p0[0], p0[1], p0[2]);
  const v1 = p1 instanceof THREE.Vector3 ? p1 : new THREE.Vector3(p1[0], p1[1], p1[2]);
  const dir = new THREE.Vector3().subVectors(v1, v0);
  const len = dir.length();
  if (len < 0.05) return null;
  const m = new THREE.Mesh(new THREE.BoxGeometry(thickA, len, thickB), mat);
  m.position.copy(v0).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize());
  m.castShadow = castShadow;
  m.receiveShadow = true;
  if (tintColor !== null && tintColor !== undefined) m.userData.tintColor = tintColor;
  parent.add(m);
  return m;
}

// ============================================================================
// SHARED LANDMARK MATERIAL POOL & CONTEXT FACTORY
// ============================================================================

/**
 * Creates a complete Landmark Builder Context shared by Hero Landmarks and all
 * 10 Wave-2 District Landmark Guild modules.
 */
export function createLandmarkContext(
  sampleTerrain,
  rootGroup = new THREE.Group(),
  nightEmissives = [],
  streetDetailBuckets = []
) {
  const sampleSidewalk = (x, z) => sampleTerrain(x, z) + SIDEWALK_OFFSET;

  // Helper: sample local ground delta (relative to landmark origin Y) at local (lx, lz)
  function sampleLocalGroundY(originXZ, baseY, rotY, lx, lz, useSidewalk = true) {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const wx = originXZ.x + lx * cosR + lz * sinR;
    const wz = originXZ.z - lx * sinR + lz * cosR;
    return (useSidewalk ? sampleSidewalk(wx, wz) : sampleTerrain(wx, wz)) - baseY;
  }

  // --- Global City-Wide Street-Detail Materials (merged into 1 group -> 3 DC total, 0 shadow DC!) ---
  const sharedPortalStoneMat = createWeatheredStoneMaterial({
    color: 0xdad2c4,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.44,
    weathering: 0.48,
    vertexColors: true,
  });
  sharedPortalStoneMat.userData.globalDetailBucket = true;
  sharedPortalStoneMat.userData.receiveShadow = true;

  const sharedWarmLobbyMat = new THREE.MeshStandardMaterial({
    color: 0xffe2a6,
    emissive: new THREE.Color(0xffb24a),
    emissiveIntensity: 0.42,
    roughness: 0.28,
    metalness: 0.08,
    envMapIntensity: 0.78,
    vertexColors: true,
  });
  sharedWarmLobbyMat.userData = { globalDetailBucket: true, receiveShadow: false };
  nightEmissives.push({ mat: sharedWarmLobbyMat, dayBase: 0.42, baseIntensity: 2.15 });

  const sharedPortalGlassMat = new THREE.MeshStandardMaterial({
    color: 0x8cc2e6,
    roughness: 0.06,
    metalness: 0.68,
    envMapIntensity: 1.52,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  sharedPortalGlassMat.userData = { globalDetailBucket: true, receiveShadow: false };

  if (Array.isArray(streetDetailBuckets)) {
    streetDetailBuckets.push(sharedPortalStoneMat, sharedWarmLobbyMat, sharedPortalGlassMat);
  }

  // --- Curated Shared Procedural Architectural Facade Textures ---
  const decoTex = makeFacadeTexture({
    bg: "#dad0be",
    win: "#283c50",
    winDeep: "#182634",
    mullion: "#c6bba6",
    sill: "#eae2d2",
    cols: 8,
    rows: 14,
    winW: 0.52,
    winH: 0.62,
    verticalRibs: true,
    ribWidth: 0.17,
    seedOffset: 1,
  });
  const decoEm = makeFacadeTexture({
    lit: "#ffd884",
    cols: 8,
    rows: 14,
    winW: 0.52,
    winH: 0.62,
    isEmissive: true,
    seedOffset: 1,
  });

  const glassTex = makeFacadeTexture({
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
  const glassEm = makeFacadeTexture({
    lit: "#e0f2ff",
    cols: 10,
    rows: 20,
    winW: 0.84,
    winH: 0.78,
    isEmissive: true,
    seedOffset: 2,
  });

  const ribbonTex = makeFacadeTexture({
    bg: "#cdd8e2",
    win: "#3f6582",
    winDeep: "#223b52",
    mullion: "#dce4ec",
    sill: "#e8eff5",
    spandrelTint: "#33475a",
    cols: 10,
    rows: 18,
    winH: 0.62,
    horizontalRibbon: true,
    seedOffset: 3,
  });
  const ribbonEm = makeFacadeTexture({
    lit: "#fff0cc",
    cols: 10,
    rows: 18,
    winH: 0.62,
    horizontalRibbon: true,
    isEmissive: true,
    seedOffset: 3,
  });
  const ribbonPbr = makeFacadePbrMap({
    cols: 10,
    rows: 18,
    winH: 0.62,
    horizontalRibbon: true,
    matRough: 0.30,
    matMetal: 0.70,
    winRough: 0.08,
    winMetal: 0.64,
  });

  const archedTex = makeFacadeTexture({
    bg: "#dcd3c2",
    win: "#253648",
    winDeep: "#14202e",
    mullion: "#cac0ac",
    sill: "#eae2d4",
    cols: 8,
    rows: 12,
    winW: 0.56,
    winH: 0.66,
    arched: "semicircular",
    seedOffset: 6,
  });
  const archedEm = makeFacadeTexture({
    lit: "#ffd884",
    cols: 8,
    rows: 12,
    winW: 0.56,
    winH: 0.66,
    arched: "semicircular",
    isEmissive: true,
    seedOffset: 6,
  });

  const textures = {
    decoTex,
    decoEm,
    glassTex,
    glassEm,
    ribbonTex,
    ribbonEm,
    ribbonPbr,
    archedTex,
    archedEm,
  };

  // --- Curated Shared Architectural Material Pool (calibrated for 4:1 HDR PMREM + AgX -> zero whiteout!) ---
  const limestone = createWeatheredStoneMaterial({
    color: 0xd8ceb9,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.46,
    weathering: 0.60,
    vertexColors: true,
  });
  const granite = createWeatheredStoneMaterial({
    color: 0xb2aa9d,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.46,
    weathering: 0.66,
    vertexColors: true,
  });
  const redBrick = createWeatheredStoneMaterial({
    color: 0xa25440,
    roughness: 0.84,
    metalness: 0.03,
    envMapIntensity: 0.44,
    weathering: 0.72,
    blockW: 0.45,
    blockH: 0.22,
    vertexColors: true,
  });
  const brownstone = createWeatheredStoneMaterial({
    color: 0x865d48,
    roughness: 0.82,
    metalness: 0.03,
    envMapIntensity: 0.44,
    weathering: 0.70,
    vertexColors: true,
  });
  const whiteMarble = createWeatheredStoneMaterial({
    color: 0xdcd5c8,
    roughness: 0.74,
    metalness: 0.04,
    envMapIntensity: 0.48,
    weathering: 0.46,
    vertexColors: true,
  });
  const concrete = createWeatheredStoneMaterial({
    color: 0xc0b9ae,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.44,
    weathering: 0.62,
    vertexColors: true,
  });
  const slateRoof = createWeatheredStoneMaterial({
    color: 0x2d3540,
    roughness: 0.74,
    metalness: 0.10,
    envMapIntensity: 0.48,
    weathering: 0.56,
    vertexColors: true,
  });
  const brushedSteel = createPatinaMetalMaterial({
    color: 0xd6dfe8,
    roughness: 0.22,
    metalness: 0.84,
    patina: 0.0,
    envMapIntensity: 1.24,
    vertexColors: true,
  });
  const darkBronze = createPatinaMetalMaterial({
    color: 0x4c3f30,
    roughness: 0.28,
    metalness: 0.80,
    patina: 0.10,
    patinaColor: 0x4f7868,
    envMapIntensity: 1.18,
    vertexColors: true,
  });
  const gildedBronze = createPatinaMetalMaterial({
    color: 0xdcb458,
    roughness: 0.23,
    metalness: 0.84,
    patina: 0.0,
    envMapIntensity: 1.26,
    vertexColors: true,
  });
  const verdigrisCopper = createPatinaMetalMaterial({
    color: 0x5aa08c,
    roughness: 0.40,
    metalness: 0.42,
    patina: 0.80,
    patinaColor: 0x4b927c,
    envMapIntensity: 0.86,
    vertexColors: true,
  });
  const curtainGlassBlue = createImperfectGlassMaterial({
    color: 0xb6d4ee,
    emissive: 0xffde9c,
    roughness: 0.07,
    metalness: 0.60,
    envMapIntensity: 1.50,
    paneW: 2.4,
    paneH: 3.8,
    rollerWave: 1.05,
    iridescence: 0.38,
    roofMat: brushedSteel,
    nightEmissives,
    baseIntensity: 1.15,
    vertexColors: true,
  });
  const curtainGlassDark = createImperfectGlassMaterial({
    color: 0x485d70,
    emissive: 0xffd482,
    roughness: 0.06,
    metalness: 0.64,
    envMapIntensity: 1.52,
    paneW: 2.2,
    paneH: 3.6,
    rollerWave: 1.10,
    iridescence: 0.42,
    roofMat: darkBronze,
    nightEmissives,
    baseIntensity: 1.22,
    vertexColors: true,
  });
  const curtainGlassGreen = createImperfectGlassMaterial({
    color: 0x90cabd,
    emissive: 0xdcf4ec,
    roughness: 0.07,
    metalness: 0.60,
    envMapIntensity: 1.48,
    paneW: 2.4,
    paneH: 3.6,
    rollerWave: 1.05,
    iridescence: 0.36,
    roofMat: brushedSteel,
    nightEmissives,
    baseIntensity: 1.12,
    vertexColors: true,
  });
  const warmCrownGlow = createImperfectGlassMaterial({
    color: 0xf4e6c8,
    emissive: 0xffd072,
    roughness: 0.12,
    metalness: 0.42,
    envMapIntensity: 1.32,
    paneW: 2.2,
    paneH: 3.4,
    rollerWave: 0.75,
    iridescence: 0.25,
    nightEmissives,
    dayBase: 0.16,
    baseIntensity: 2.40,
    vertexColors: true,
  });
  const coolCrownGlow = createImperfectGlassMaterial({
    color: 0xd8eefc,
    emissive: 0xa2dcff,
    roughness: 0.10,
    metalness: 0.48,
    envMapIntensity: 1.40,
    paneW: 2.2,
    paneH: 3.4,
    rollerWave: 0.80,
    iridescence: 0.35,
    nightEmissives,
    dayBase: 0.16,
    baseIntensity: 2.45,
    vertexColors: true,
  });
  const water = new THREE.MeshStandardMaterial({
    color: 0x104660,
    emissive: new THREE.Color(0x2c7ea8),
    emissiveIntensity: 0.06,
    roughness: 0.09,
    metalness: 0.52,
    envMapIntensity: 1.32,
    vertexColors: true,
  });
  nightEmissives.push({ mat: water, dayBase: 0.06, baseIntensity: 1.05 });

  const foliage = new THREE.MeshStandardMaterial({
    color: 0x4c8646,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.38,
    vertexColors: true,
  });

  const mats = {
    // Global 3-DC street detail pool
    portalStone: sharedPortalStoneMat,
    warmLobby: sharedWarmLobbyMat,
    portalGlass: sharedPortalGlassMat,
    // Curated weathered stone & masonry
    limestone,
    granite,
    redBrick,
    brownstone,
    whiteMarble,
    concrete,
    slateRoof,
    // Curated patina metals
    brushedSteel,
    darkBronze,
    gildedBronze,
    verdigrisCopper,
    // Curated imperfect curtain-wall glass & crown glow
    curtainGlassBlue,
    curtainGlassDark,
    curtainGlassGreen,
    warmCrownGlow,
    coolCrownGlow,
    // Landscape accents
    water,
    foliage,
  };

  // --- Core Geometry Placement & Primitive Builders ---

  function placeAt(lat, lon, rotY = GRID_ROT, forcedY = null) {
    const p = latLonToLocal(lat, lon);
    const y = forcedY !== null ? forcedY : sampleSidewalk(p.x, p.z);
    const g = new THREE.Group();
    g.position.set(p.x, y, p.z);
    g.rotation.y = rotY;
    rootGroup.add(g);
    return g;
  }

  function addBox(
    parent,
    w,
    h,
    d,
    yBot,
    mat,
    x = 0,
    z = 0,
    rotY = 0,
    castShadow = true,
    tintColor = null
  ) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, yBot + h * 0.5, z);
    if (rotY) m.rotation.y = rotY;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (tintColor !== null && tintColor !== undefined) m.userData.tintColor = tintColor;
    parent.add(m);
    return m;
  }

  function addTintedBox(parent, w, h, d, yBot, mat, x = 0, z = 0, tintColor = null, castShadow = true) {
    return addBox(parent, w, h, d, yBot, mat, x, z, 0, castShadow, tintColor);
  }

  function addCyl(
    parent,
    rTop,
    rBot,
    h,
    segs,
    yBot,
    mat,
    x = 0,
    z = 0,
    castShadow = true,
    tintColor = null
  ) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat);
    m.position.set(x, yBot + h * 0.5, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (tintColor !== null && tintColor !== undefined) m.userData.tintColor = tintColor;
    parent.add(m);
    return m;
  }

  /**
   * Extrudes a 2D polygon footprint cleanly along +Y from `yBot` to `yBot + h`.
   * Accepts `pts2D` as:
   *   - Array of `[x, z]` or `{ x, z }` points in exact landmark-local XZ meters
   *     (automatically maps `(x, z) -> Shape(x, -z)` so `rotateX(-PI/2)` restores exact `(x, y, z)`!)
   *   - OR a pre-built `THREE.Shape` (interpreted in standard ExtrudeGeometry coordinates where shape +Y maps to local -Z).
   */
  function addPolyExtrude(
    parent,
    pts2D,
    yBot,
    h,
    mat,
    castShadow = true,
    tintColor = null,
    opts = {}
  ) {
    let shape;
    if (pts2D instanceof THREE.Shape) {
      shape = pts2D;
    } else {
      shape = new THREE.Shape();
      for (let i = 0; i < pts2D.length; i++) {
        const pt = pts2D[i];
        const px = Array.isArray(pt) ? pt[0] : pt.x;
        const pz = Array.isArray(pt) ? pt[1] : pt.z;
        if (i === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      }
      shape.closePath();
      if (Array.isArray(opts.holes)) {
        for (const holePts of opts.holes) {
          const hp = new THREE.Path();
          for (let i = 0; i < holePts.length; i++) {
            const pt = holePts[i];
            const px = Array.isArray(pt) ? pt[0] : pt.x;
            const pz = Array.isArray(pt) ? pt[1] : pt.z;
            if (i === 0) hp.moveTo(px, -pz);
            else hp.lineTo(px, -pz);
          }
          hp.closePath();
          shape.holes.push(hp);
        }
      }
    }

    const g = new THREE.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: !!opts.bevelEnabled,
      bevelThickness: opts.bevelThickness ?? 0.3,
      bevelSize: opts.bevelSize ?? 0.3,
      bevelSegments: opts.bevelSegments ?? 1,
      curveSegments: opts.curveSegments ?? 16,
    });
    g.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(g, mat);
    m.position.set(opts.x ?? 0, yBot, opts.z ?? 0);
    if (opts.rotY) m.rotation.y = opts.rotY;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (tintColor !== null && tintColor !== undefined) m.userData.tintColor = tintColor;
    parent.add(m);
    return m;
  }

  /**
   * Builds a watertight lofted/tapered/canted prism between arbitrary matching bottom & top rings
   * (`botPts`, `topPts` in CCW order when viewed from +Y, each entry Vector3 or [x,y,z]).
   */
  function addLoftedPrism(
    parent,
    botPts,
    topPts,
    mat,
    castShadow = true,
    tintColor = null,
    capTop = true
  ) {
    const B = botPts.map((p) => (p instanceof THREE.Vector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
    const T = topPts.map((p) => (p instanceof THREE.Vector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
    const n = Math.min(B.length, T.length);
    if (n < 3) return null;

    // Auto-orient winding so side normals point outward from centroid
    let signedArea = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      signedArea += B[i].x * B[j].z - B[j].x * B[i].z;
    }
    // In Three.js XZ (X right, Z down-screen): signedArea < 0 means CCW looking from +Y -> outward wall winding (B[i], B[j], T[j])
    const flip = signedArea > 0;
    const pos = [];
    const pushTri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (flip) {
        pushTri(B[j], B[i], T[i]);
        pushTri(B[j], T[i], T[j]);
      } else {
        pushTri(B[i], B[j], T[j]);
        pushTri(B[i], T[j], T[i]);
      }
    }
    if (capTop) {
      for (let i = 1; i < n - 1; i++) {
        if (flip) pushTri(T[0], T[i + 1], T[i]);
        else pushTri(T[0], T[i], T[i + 1]);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    if (tintColor !== null && tintColor !== undefined) m.userData.tintColor = tintColor;
    parent.add(m);
    return m;
  }

  function addParapetRim(parent, w, d, yBot, rimH, thick, mat, x = 0, z = 0, tintColor = null) {
    addBox(parent, w, rimH, thick, yBot, mat, x, z + d * 0.5 - thick * 0.5, 0, true, tintColor);
    addBox(parent, w, rimH, thick, yBot, mat, x, z - d * 0.5 + thick * 0.5, 0, true, tintColor);
    addBox(parent, thick, rimH, Math.max(0.4, d - thick * 2), yBot, mat, x + w * 0.5 - thick * 0.5, z, 0, true, tintColor);
    addBox(parent, thick, rimH, Math.max(0.4, d - thick * 2), yBot, mat, x - w * 0.5 + thick * 0.5, z, 0, true, tintColor);
  }

  // Subtle dark-granite sub-foundation aprons guaranteeing ZERO floating corners on sloped NYC streets!
  function addFoundationApron(parent, w, d, x = 0, z = 0, yBot = -2.4, yTop = 0.05) {
    const h = Math.max(0.2, yTop - yBot);
    const m = addBox(parent, w + 0.36, h, d + 0.36, yBot, sharedPortalStoneMat, x, z, 0, false, 0x363b42);
    m.receiveShadow = true;
    return m;
  }

  function addFoundationCylApron(parent, rX, rZ, segs = 28, x = 0, z = 0, yBot = -2.4, yTop = 0.05) {
    const h = Math.max(0.2, yTop - yBot);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, h, segs), sharedPortalStoneMat);
    m.scale.set(rX + 0.22, 1, rZ + 0.22);
    m.position.set(x, yBot + h * 0.5, z);
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.tintColor = 0x363b42;
    parent.add(m);
    return m;
  }

  function addFoundationShapeApron(parent, shapeOrPts, bevelPad = 0.22, x = 0, z = 0, yBot = -2.4, yTop = 0.05) {
    let shape;
    if (shapeOrPts instanceof THREE.Shape) {
      shape = shapeOrPts;
    } else {
      shape = new THREE.Shape();
      for (let i = 0; i < shapeOrPts.length; i++) {
        const pt = shapeOrPts[i];
        const px = Array.isArray(pt) ? pt[0] : pt.x;
        const pz = Array.isArray(pt) ? pt[1] : pt.z;
        if (i === 0) shape.moveTo(px, -pz);
        else shape.lineTo(px, -pz);
      }
      shape.closePath();
    }
    const h = Math.max(0.2, yTop - yBot - (bevelPad > 0.01 ? 0.04 : 0));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: bevelPad > 0.01,
      bevelThickness: 0.02,
      bevelSize: bevelPad,
      bevelSegments: 1,
    });
    g.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(g, sharedPortalStoneMat);
    m.position.set(x, yBot + (bevelPad > 0.01 ? 0.02 : 0), z);
    m.castShadow = false;
    m.receiveShadow = true;
    m.userData.tintColor = 0x363b42;
    parent.add(m);
    return m;
  }

  /**
   * Versatile Curved / Concave-Sweeping / Undulating / Elliptical / Corseted Glass & Metal Wall Builder!
   * Supports:
   *   - Mode A (Planar-Span Concave/Wavy Curtain Wall — pass `width`):
   *       Grace Bldg, Solow Bldg (`curveDepth`, `curvePower`), Gehry 8 Spruce (`waveAmp`, `waveFreqU`, `waveFreqV`),
   *       or custom `zOffsetFn(t, u)`. Faces local +Z (rotate with `rotY`).
   *   - Mode B (Closed/Open Radial Loft — omit `width`):
   *       Lipstick Bldg (`rX`, `rZ`), Guggenheim (`rX: t => ...`), 15 Hudson Yards (`radiusFn(theta, t)`).
   * Bakes continuous arc-length metric UVs (`preserveMetricUv: true`) so glass mullions & panes
   * wrap smoothly around curves with ZERO seams!
   */
  function addCurvedGlassWall(
    parent,
    {
      yBot = 0,
      yTop = 100,
      heightSegs = 12,
      radialSegs = 28,
      width = null,
      curveDepth = 0,
      curvePower = 2.0,
      zOffsetFn = null,
      cx = 0,
      cz = 0,
      rX = 20,
      rZ = 20,
      thetaStart = 0,
      thetaLength = Math.PI * 2,
      radiusFn = null,
      waveAmp = 0,
      waveFreqU = 4,
      waveFreqV = 3,
      x = 0,
      z = 0,
      rotY = 0,
      mat = curtainGlassBlue,
      capTop = false,
      capMat = null,
      doubleSided = false,
      castShadow = true,
      tintColor = null,
    } = {}
  ) {
    const cols = Math.max(2, Math.round(radialSegs));
    const rows = Math.max(1, Math.round(heightSegs));
    const hTotal = yTop - yBot;
    const isPlanarSpan = width !== null && width !== undefined;
    const isClosedLoop = !isPlanarSpan && Math.abs(thetaLength) >= Math.PI * 2 - 1e-4;

    // Build (rows+1) x (cols+1) grid of 3D points + arc-length metric UVs
    const grid = [];
    const arcU = [];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const y = yBot + t * hTotal;
      const rowPts = [];
      const rowU = [];
      let accumU = 0;

      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        let px, pz;
        if (isPlanarSpan) {
          px = (u - 0.5) * width;
          let zOff = 0;
          if (typeof zOffsetFn === "function") {
            zOff = zOffsetFn(t, u);
          } else if (curveDepth !== 0) {
            // Concave hyperbolic/parabolic sweep: widest at bottom (z = +curveDepth), recessed at top (z = 0)
            zOff = curveDepth * Math.pow(Math.max(0, 1.0 - t), curvePower);
          }
          if (waveAmp !== 0) {
            zOff += Math.sin(u * Math.PI * 2 * waveFreqU + t * Math.PI * 2 * waveFreqV) * waveAmp;
          }
          pz = zOff;
        } else {
          const theta = thetaStart + u * thetaLength;
          if (typeof radiusFn === "function") {
            const res = radiusFn(theta, t);
            if (Array.isArray(res)) {
              px = cx + res[0];
              pz = cz + res[1];
            } else {
              const rad = res + (waveAmp !== 0 ? Math.sin(theta * waveFreqU + t * Math.PI * 2 * waveFreqV) * waveAmp : 0);
              px = cx + Math.cos(theta) * rad;
              pz = cz - Math.sin(theta) * rad;
            }
          } else {
            const rxVal = typeof rX === "function" ? rX(t) : rX;
            const rzVal = typeof rZ === "function" ? rZ(t) : rZ;
            const wMod =
              waveAmp !== 0
                ? 1.0 + (Math.sin(theta * waveFreqU + t * Math.PI * 2 * waveFreqV) * waveAmp) / Math.max(1.0, (rxVal + rzVal) * 0.5)
                : 1.0;
            // CCW in XZ looking from +Y: (+cos(theta), -sin(theta))
            px = cx + Math.cos(theta) * rxVal * wMod;
            pz = cz - Math.sin(theta) * rzVal * wMod;
          }
        }
        const pt = new THREE.Vector3(px, y, pz);
        if (c > 0) {
          const prev = rowPts[c - 1];
          accumU += Math.hypot(pt.x - prev.x, pt.z - prev.z);
        }
        rowPts.push(pt);
        rowU.push(accumU);
      }
      grid.push(rowPts);
      arcU.push(rowU);
    }

    const pos = [];
    const uv = [];
    const pushQuad = (a, b, c, d, ua, va, ub, vb, uc, vc, ud, vd) => {
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      uv.push(ua, va, ub, vb, uc, vc);
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      uv.push(ua, va, uc, vc, ud, vd);
      if (doubleSided) {
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        uv.push(ua, va, uc, vc, ub, vb);
        pos.push(a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
        uv.push(ua, va, ud, vd, uc, vc);
      }
    };

    for (let r = 0; r < rows; r++) {
      const y0 = grid[r][0].y;
      const y1 = grid[r + 1][0].y;
      for (let c = 0; c < cols; c++) {
        const p00 = grid[r][c];
        const p10 = grid[r][c + 1];
        const p11 = grid[r + 1][c + 1];
        const p01 = grid[r + 1][c];
        pushQuad(
          p00, p10, p11, p01,
          arcU[r][c], y0,
          arcU[r][c + 1], y0,
          arcU[r + 1][c + 1], y1,
          arcU[r + 1][c], y1
        );
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0, z);
    if (rotY) mesh.rotation.y = rotY;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.preserveMetricUv = true;
    if (tintColor !== null && tintColor !== undefined) mesh.userData.tintColor = tintColor;
    parent.add(mesh);

    // Optional flat roof cap for closed curved towers
    if (capTop && isClosedLoop) {
      const topRow = grid[rows];
      let sumX = 0, sumZ = 0;
      for (let c = 0; c < cols; c++) {
        sumX += topRow[c].x;
        sumZ += topRow[c].z;
      }
      const centerTop = new THREE.Vector3(sumX / cols, yTop, sumZ / cols);
      const capPos = [];
      for (let c = 0; c < cols; c++) {
        const a = topRow[c];
        const b = topRow[(c + 1) % cols];
        // Upward (+Y) normal for CCW ring in XZ
        capPos.push(centerTop.x, centerTop.y, centerTop.z, a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const capGeo = new THREE.BufferGeometry();
      capGeo.setAttribute("position", new THREE.Float32BufferAttribute(capPos, 3));
      capGeo.computeVertexNormals();
      const capMesh = new THREE.Mesh(capGeo, capMat || mat.userData?.roofMat || mat);
      capMesh.position.set(x, 0, z);
      if (rotY) capMesh.rotation.y = rotY;
      capMesh.castShadow = castShadow;
      capMesh.receiveShadow = true;
      parent.add(capMesh);
    }

    return mesh;
  }

  /**
   * 3D Structural Steel / Bronze Diagrid Exoskeleton Panel Builder!
   * Mounts crisp diamond/X-braced structural diagonal struts onto any vertical or leaning quad wall.
   */
  function addDiagridPanel(
    parent,
    {
      pBL = null,
      pBR = null,
      pTL = null,
      pTR = null,
      x = 0,
      z = 0,
      rotY = 0,
      width = 30,
      yBot = 0,
      yTop = 100,
      baysX = 4,
      tiersY = 6,
      strutWidth = 0.65,
      strutDepth = 0.65,
      includeHorizBelts = true,
      beltEvery = 1,
      mat = brushedSteel,
      castShadow = true,
      tintColor = null,
    } = {}
  ) {
    const toV3 = (p) => (p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2]));
    let vBL, vBR, vTL, vTR;
    let targetParent = parent;
    let grp = null;

    if (pBL && pBR && pTL && pTR) {
      vBL = toV3(pBL);
      vBR = toV3(pBR);
      vTL = toV3(pTL);
      vTR = toV3(pTR);
    } else {
      grp = new THREE.Group();
      grp.position.set(x, 0, z);
      if (rotY) grp.rotation.y = rotY;
      parent.add(grp);
      targetParent = grp;
      vBL = new THREE.Vector3(-width * 0.5, yBot, 0);
      vBR = new THREE.Vector3(width * 0.5, yBot, 0);
      vTL = new THREE.Vector3(-width * 0.5, yTop, 0);
      vTR = new THREE.Vector3(width * 0.5, yTop, 0);
    }

    const bilerp = (u, v) => {
      const bot = new THREE.Vector3().lerpVectors(vBL, vBR, u);
      const top = new THREE.Vector3().lerpVectors(vTL, vTR, u);
      return bot.lerp(top, v);
    };

    const bx = Math.max(1, Math.round(baysX));
    const ty = Math.max(1, Math.round(tiersY));
    const stepBelt = Math.max(1, Math.round(beltEvery));

    for (let r = 0; r < ty; r++) {
      const v0 = r / ty;
      const v1 = (r + 1) / ty;
      const shift = r % 2 === 0;

      if (includeHorizBelts && r % stepBelt === 0) {
        addRibStrut(targetParent, bilerp(0, v0), bilerp(1, v0), strutWidth * 0.9, strutDepth * 0.9, mat, false, tintColor);
      }
      for (let k = 0; k < bx; k++) {
        const u0 = k / bx;
        const u1 = (k + 1) / bx;
        const uMid = (u0 + u1) * 0.5;
        if (shift) {
          addRibStrut(targetParent, bilerp(u0, v0), bilerp(uMid, v1), strutWidth, strutDepth, mat, castShadow, tintColor);
          addRibStrut(targetParent, bilerp(u1, v0), bilerp(uMid, v1), strutWidth, strutDepth, mat, castShadow, tintColor);
        } else {
          addRibStrut(targetParent, bilerp(uMid, v0), bilerp(u0, v1), strutWidth, strutDepth, mat, castShadow, tintColor);
          addRibStrut(targetParent, bilerp(uMid, v0), bilerp(u1, v1), strutWidth, strutDepth, mat, castShadow, tintColor);
        }
      }
    }
    if (includeHorizBelts) {
      addRibStrut(targetParent, vTL, vTR, strutWidth * 0.95, strutDepth * 0.95, mat, false, tintColor);
    }

    return grp || targetParent;
  }

  /**
   * Reusable 1:1 Grand Skyscraper Lobby Entrance Helper (Art Deco or Contemporary Modern):
   * Protruding illuminated marquee canopy, deep recessed vestibule jambs, warm glowing double-height
   * lobby backdrop, 1–3 detailed 3D cylindrical glass revolving doors with central rotor shafts &
   * 4 cruciform wings, and flanking double glass swing doors with pull handles!
   * Local +Z faces outward toward the street; y = 0 sits dead-flush on the raised +0.44m sidewalk!
   */
  function addGrandRevolvingPortal(parent, x, z, rotY, width, height, matsArg = {}) {
    const frameMat = matsArg.frameMat || brushedSteel;
    const frameTint = matsArg.frameTint ?? null;
    const surroundMat = matsArg.surroundMat || sharedPortalStoneMat;
    const surroundTint = matsArg.surroundTint ?? null;
    const accentMat = matsArg.accentMat || frameMat;
    const accentTint = matsArg.accentTint ?? frameTint;
    const style = matsArg.style || "modern";
    const canopyDepth = matsArg.canopyDepth ?? (style === "deco" ? 3.5 : 3.0);
    const canopyY = matsArg.canopyY ?? Math.max(3.55, Math.min(4.35, height * 0.45));

    const portal = new THREE.Group();
    portal.position.set(x, 0, z);
    portal.rotation.y = rotY;
    parent.add(portal);

    const jambW = Math.min(1.45, Math.max(0.75, width * 0.095));
    const innerW = Math.max(3.6, width - jambW * 2);
    const jambDepth = style === "deco" ? 1.85 : 1.55;

    // 1. Flush dark-granite sidewalk threshold slab (-0.45m .. +0.06m)
    addTintedBox(portal, width + 1.1, 0.51, jambDepth + 1.55, -0.45, sharedPortalStoneMat, 0, (jambDepth + 1.55) * 0.5 - 0.1, 0x32373e, false);

    // 2. Deep Recessed Vestibule Surround Jambs & Sculpted Entablature Lintel
    for (const side of [-1, 1]) {
      const px = side * (innerW * 0.5 + jambW * 0.5);
      addTintedBox(portal, jambW, height, jambDepth, 0.0, surroundMat, px, jambDepth * 0.5, surroundTint, true);
      addTintedBox(portal, 0.30, height - 0.85, jambDepth * 0.62, 0.05, surroundMat, side * (innerW * 0.5 - 0.12), jambDepth * 0.31, surroundTint, false);
      addTintedBox(portal, 0.16, height - 0.4, 0.22, 0.05, accentMat, side * (innerW * 0.5 + 0.04), jambDepth + 0.02, accentTint, false);
    }
    const lintelH = style === "deco" ? 1.25 : 0.92;
    addTintedBox(portal, width + 0.42, lintelH, jambDepth + 0.18, height - lintelH, surroundMat, 0, (jambDepth + 0.18) * 0.5, surroundTint, true);
    if (style === "deco") {
      addTintedBox(portal, width * 0.72, 0.72, jambDepth + 0.05, height, surroundMat, 0, (jambDepth + 0.05) * 0.5, surroundTint, true);
      addTintedBox(portal, innerW + 0.8, 0.24, 0.24, height - lintelH * 0.5, accentMat, 0, jambDepth + 0.14, accentTint, false);
    } else {
      addTintedBox(portal, width + 0.48, 0.18, 0.26, height - 0.16, frameMat, 0, jambDepth + 0.12, frameTint, false);
    }

    // 3. Warm Glowing Double-Height Lobby Interior Backdrop (zero z-fighting!)
    const lobbyTopY = height - lintelH + 0.05;
    addTintedBox(portal, innerW - 0.12, lobbyTopY - 0.05, 0.14, 0.05, sharedWarmLobbyMat, 0, 0.18, null, false);
    addTintedBox(portal, innerW - 0.25, 0.10, jambDepth * 0.72, lobbyTopY - 0.14, sharedWarmLobbyMat, 0, jambDepth * 0.44, null, false);

    // 4. Double-Height Upper Glazed Transom Wall with Architectural Mullions
    const upperBot = 3.05;
    const upperH = lobbyTopY - upperBot;
    if (upperH > 0.65) {
      addTintedBox(portal, innerW, 0.26, 0.58, upperBot - 0.18, frameMat, 0, 0.72, frameTint, false);
      addTintedBox(portal, innerW - 0.18, upperH, 0.06, upperBot, sharedPortalGlassMat, 0, 0.62, null, false);
      const mCols = Math.max(2, Math.round(innerW / 1.85));
      for (let i = 1; i < mCols; i++) {
        const mx = -innerW * 0.5 + (i / mCols) * innerW;
        addTintedBox(portal, 0.11, upperH, 0.22, upperBot, frameMat, mx, 0.68, frameTint, false);
      }
      if (upperH > 2.6) {
        const midY = upperBot + upperH * 0.5;
        addTintedBox(portal, innerW, 0.14, 0.24, midY, frameMat, 0, 0.68, frameTint, false);
        if (style === "deco") {
          for (let i = 0; i < mCols; i++) {
            const mx = -innerW * 0.5 + ((i + 0.5) / mCols) * innerW;
            addTintedBox(portal, 0.08, upperH * 0.42, 0.12, upperBot + 0.2, accentMat, mx, 0.70, accentTint, false);
          }
        }
      }
    }

    // 5. 1–3 Detailed 3D Cylindrical Glass Revolving Doors with Central Rotor Shafts & 4 Wings
    let revCount = matsArg.revolvingCount ?? (innerW >= 11.2 ? 3 : innerW >= 6.8 ? 2 : 1);
    const revR = 1.06;
    const revSpacing = 2.52;
    while (revCount > 1 && revCount * revSpacing > innerW - 1.2) revCount--;
    const revSpan = revCount * revSpacing;
    const revZ = Math.min(jambDepth - 0.18, 1.22);

    const drumGlassRightGeo = new THREE.CylinderGeometry(revR, revR, 2.34, 10, 1, true, Math.PI * 0.22, Math.PI * 0.56);
    const drumGlassLeftGeo = new THREE.CylinderGeometry(revR, revR, 2.34, 10, 1, true, Math.PI * 1.22, Math.PI * 0.56);
    const drumCapGeo = new THREE.CylinderGeometry(revR + 0.09, revR + 0.09, 0.36, 18);
    const baseRingGeo = new THREE.TorusGeometry(revR + 0.02, 0.045, 5, 18);
    const rotorShaftGeo = new THREE.CylinderGeometry(0.085, 0.085, 2.44, 8);

    for (let r = 0; r < revCount; r++) {
      const rx = (r - (revCount - 1) * 0.5) * revSpacing;

      const cap = new THREE.Mesh(drumCapGeo, frameMat);
      cap.position.set(rx, 2.66, revZ);
      cap.castShadow = true;
      if (frameTint !== null) cap.userData.tintColor = frameTint;
      portal.add(cap);

      const track = new THREE.Mesh(baseRingGeo, frameMat);
      track.rotation.x = Math.PI * 0.5;
      track.position.set(rx, 0.08, revZ);
      if (frameTint !== null) track.userData.tintColor = frameTint;
      portal.add(track);

      for (const arcGeo of [drumGlassRightGeo, drumGlassLeftGeo]) {
        const arc = new THREE.Mesh(arcGeo, sharedPortalGlassMat);
        arc.position.set(rx, 1.31, revZ);
        arc.castShadow = false;
        portal.add(arc);
      }

      for (const ang of [Math.PI * 0.22, Math.PI * 0.78, Math.PI * 1.22, Math.PI * 1.78]) {
        addTintedBox(
          portal,
          0.085,
          2.42,
          0.085,
          0.06,
          frameMat,
          rx + Math.sin(ang) * revR,
          revZ + Math.cos(ang) * revR,
          frameTint,
          false
        );
      }

      const shaft = new THREE.Mesh(rotorShaftGeo, frameMat);
      shaft.position.set(rx, 1.28, revZ);
      if (frameTint !== null) shaft.userData.tintColor = frameTint;
      portal.add(shaft);

      const wingW = (revR - 0.08) * 2.0;
      for (const wingAng of [0.45, 0.45 + Math.PI * 0.5]) {
        const wg = new THREE.Group();
        wg.position.set(rx, 0, revZ);
        wg.rotation.y = wingAng;
        portal.add(wg);
        addTintedBox(wg, wingW - 0.10, 2.12, 0.04, 0.28, sharedPortalGlassMat, 0, 0, null, false);
        addTintedBox(wg, wingW, 0.22, 0.075, 0.08, frameMat, 0, 0, frameTint, false);
        addTintedBox(wg, wingW, 0.11, 0.075, 2.38, frameMat, 0, 0, frameTint, false);
        addTintedBox(wg, wingW - 0.06, 0.065, 0.11, 1.04, accentMat, 0, 0, accentTint, false);
        addTintedBox(wg, 0.07, 2.38, 0.075, 0.08, frameMat, -wingW * 0.5 + 0.035, 0, frameTint, false);
        addTintedBox(wg, 0.07, 2.38, 0.075, 0.08, frameMat, wingW * 0.5 - 0.035, 0, frameTint, false);
      }
    }

    // 6. Flanking Double Glass & Metal Swing Doors
    const sideSpace = (innerW - revSpan) * 0.5;
    if (sideSpace >= 1.15) {
      const doorW = Math.min(2.15, sideSpace - 0.18);
      const doorZ = 0.90;
      for (const side of [-1, 1]) {
        const dx = side * (revSpan * 0.5 + sideSpace * 0.5);
        addTintedBox(portal, doorW - 0.14, 2.24, 0.05, 0.24, sharedPortalGlassMat, dx, doorZ, null, false);
        addTintedBox(portal, doorW, 0.20, 0.09, 0.06, frameMat, dx, doorZ, frameTint, false);
        addTintedBox(portal, doorW, 0.14, 0.09, 2.48, frameMat, dx, doorZ, frameTint, false);
        addTintedBox(portal, 0.09, 2.52, 0.10, 0.06, frameMat, dx, doorZ, frameTint, false);
        addTintedBox(portal, 0.09, 2.52, 0.10, 0.06, frameMat, dx - doorW * 0.5, doorZ, frameTint, false);
        addTintedBox(portal, 0.09, 2.52, 0.10, 0.06, frameMat, dx + doorW * 0.5, doorZ, frameTint, false);
        addTintedBox(portal, 0.05, 0.54, 0.08, 0.96, accentMat, dx - 0.14, doorZ + 0.09, accentTint, false);
        addTintedBox(portal, 0.05, 0.54, 0.08, 0.96, accentMat, dx + 0.14, doorZ + 0.09, accentTint, false);
      }
    }

    // 7. Protruding Illuminated Marquee Canopy (Art Deco stepped marquee OR sleek cantilevered modern glass)
    const canW = Math.min(width + 0.65, innerW + jambW * 1.9);
    const canZ0 = jambDepth * 0.72;
    const canZMid = canZ0 + canopyDepth * 0.5;
    const canZFront = canZ0 + canopyDepth;

    if (style === "deco") {
      addTintedBox(portal, canW, 0.42, canopyDepth, canopyY, frameMat, 0, canZMid, frameTint, true);
      addTintedBox(portal, canW * 0.94, 0.24, canopyDepth * 0.92, canopyY + 0.42, frameMat, 0, canZMid - 0.06, frameTint, true);
      addTintedBox(portal, canW + 0.14, 0.10, 0.14, canopyY + 0.18, accentMat, 0, canZFront + 0.04, accentTint, false);
      addTintedBox(portal, canW * 0.56, 0.28, 0.08, canopyY + 0.10, sharedWarmLobbyMat, 0, canZFront + 0.06, null, false);
      addTintedBox(portal, canW * 0.84, 0.07, canopyDepth * 0.76, canopyY - 0.04, sharedWarmLobbyMat, 0, canZMid, null, false);
      const tieTopY = Math.min(height - 0.8, canopyY + 2.55);
      for (const side of [-1, 1]) {
        const tx = side * (canW * 0.42);
        addRibStrut(
          portal,
          new THREE.Vector3(tx, canopyY + 0.55, canZFront - 0.35),
          new THREE.Vector3(tx, tieTopY, jambDepth),
          0.11,
          0.11,
          accentMat,
          false,
          accentTint
        );
      }
    } else {
      addTintedBox(portal, canW, 0.22, 0.28, canopyY, frameMat, 0, canZFront - 0.14, frameTint, true);
      addTintedBox(portal, canW, 0.22, 0.24, canopyY, frameMat, 0, canZ0 + 0.12, frameTint, false);
      const ribN = Math.max(3, Math.round(canW / 2.6));
      for (let i = 0; i <= ribN; i++) {
        const rx = -canW * 0.5 + (i / ribN) * canW;
        addTintedBox(portal, 0.14, 0.22, canopyDepth, canopyY, frameMat, rx, canZMid, frameTint, true);
      }
      addTintedBox(portal, canW - 0.22, 0.06, canopyDepth - 0.28, canopyY + 0.14, sharedPortalGlassMat, 0, canZMid, null, false);
      addTintedBox(portal, canW * 0.82, 0.06, 0.26, canopyY - 0.03, sharedWarmLobbyMat, 0, canZMid, null, false);
      const tieTopY = Math.min(height - 0.7, canopyY + 2.35);
      for (const side of [-1, 1]) {
        const tx = side * (canW * 0.40);
        addRibStrut(
          portal,
          new THREE.Vector3(tx, canopyY + 0.20, canZFront - 0.30),
          new THREE.Vector3(tx, tieTopY, jambDepth),
          0.08,
          0.08,
          frameMat,
          false,
          frameTint
        );
      }
    }

    return portal;
  }

  /**
   * Reusable 1:1 Classical / Beaux-Arts / Gothic Monument Grand Staircase & Bronze Portal Helper
   * (Includes exact sloped-sidewalk zero-cliff support: `baseY`, `cheekMinHeightPos`, `cheekMinHeightNeg`, `sidewalkYAtLocalX`!).
   */
  function addClassicalMonumentSteps(parent, x, z, rotY, width, numSteps, stepDepth, stepRise, matsArg = {}) {
    const stoneMat = matsArg.stoneMat || sharedPortalStoneMat;
    const stoneTint = matsArg.stoneTint ?? null;
    const portalMat = matsArg.portalMat || stoneMat;
    const portalTint = matsArg.portalTint ?? null;
    const bronzeMat = matsArg.bronzeMat || darkBronze;
    const bronzeTint = matsArg.bronzeTint ?? null;
    const landingDepth = matsArg.landingDepth ?? 2.2;
    const portalZ = matsArg.portalZ ?? 0.0;
    const portalCount = matsArg.portalCount ?? 1;
    const portalSpacing = matsArg.portalSpacing ?? width * 0.32;
    const portalWidth = matsArg.portalWidth ?? Math.min(4.8, width * 0.34);
    const portalHeight = matsArg.portalHeight ?? 5.2;
    const archStyle = matsArg.archStyle || "semicircular";
    const baseY = matsArg.baseY ?? 0.0;

    const totalRise = numSteps * stepRise;
    const totalRun = numSteps * stepDepth;
    const cheekW = matsArg.cheekWidth ?? Math.min(1.55, Math.max(0.95, width * 0.048));

    const stepsGroup = new THREE.Group();
    stepsGroup.position.set(x, baseY, z);
    stepsGroup.rotation.y = rotY;
    parent.add(stepsGroup);

    // 1. Solid Dark-Granite Sub-Foundation Skirt under entire staircase & landing
    const totalZMin = Math.min(0, portalZ) - 0.3;
    const totalZMax = landingDepth + totalRun + 0.35;
    addTintedBox(
      stepsGroup,
      width + cheekW * 2 + 0.4,
      2.45,
      totalZMax - totalZMin,
      -2.40,
      sharedPortalStoneMat,
      0,
      (totalZMin + totalZMax) * 0.5,
      0x363b42,
      false
    );

    // 2. Top Landing Platform
    if (landingDepth > 0.05 || portalZ < -0.05) {
      const landZ0 = Math.min(0, portalZ) - 0.2;
      const landLen = landingDepth - landZ0;
      addTintedBox(stepsGroup, width + 0.2, totalRise + 0.35, landLen, -0.35, stoneMat, 0, landZ0 + landLen * 0.5, stoneTint, true);
    }

    // 3. Tiered Crisp Bullnose Marble/Granite Grand Steps descending cleanly to y = 0 sidewalk!
    for (let s = 0; s < numSteps; s++) {
      const stepTop = (numSteps - s) * stepRise;
      const sz = landingDepth + s * stepDepth + stepDepth * 0.5;
      addTintedBox(stepsGroup, width, stepTop + 0.25, stepDepth + 0.02, -0.25, stoneMat, 0, sz, stoneTint, true);
      addTintedBox(stepsGroup, width + 0.04, 0.055, stepDepth + 0.06, stepTop - 0.05, stoneMat, 0, sz + 0.02, stoneTint, false);
    }

    // 4. Solid Stepped Side Cheek Walls + Classical Bronze Pedestal Lamps
    const cheekZ0 = Math.min(0, landingDepth - 0.6);
    const cheekLen = landingDepth + totalRun - cheekZ0;
    const segs = 4;
    for (const side of [-1, 1]) {
      const cx = side * (width * 0.5 + cheekW * 0.5);
      const minNewelH = side > 0 ? (matsArg.cheekMinHeightPos ?? 1.35) : (matsArg.cheekMinHeightNeg ?? 1.35);
      for (let k = 0; k < segs; k++) {
        const f0 = k / segs;
        const f1 = (k + 1) / segs;
        const segLen = cheekLen / segs + 0.06;
        const segZ = cheekZ0 + (f0 + f1) * 0.5 * cheekLen;
        const wallH = Math.max(minNewelH - 0.18, totalRise * (1 - f0 * 0.85) + 0.95);
        addTintedBox(stepsGroup, cheekW, wallH + 0.35, segLen, -0.35, stoneMat, cx, segZ, stoneTint, true);
        addTintedBox(stepsGroup, cheekW + 0.16, 0.14, segLen + 0.06, wallH - 0.02, stoneMat, cx, segZ, stoneTint, false);
      }
      const newelZ = landingDepth + totalRun + 0.15;
      const newelH = minNewelH;
      addTintedBox(stepsGroup, cheekW + 0.24, newelH + 0.35, cheekW + 0.24, -0.35, stoneMat, cx, newelZ, stoneTint, true);
      addTintedBox(stepsGroup, cheekW + 0.38, 0.18, cheekW + 0.38, newelH, stoneMat, cx, newelZ, stoneTint, false);
      const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 1.55, 8), bronzeMat);
      lampStem.position.set(cx, newelH + 0.18 + 0.775, newelZ);
      if (bronzeTint !== null) lampStem.userData.tintColor = bronzeTint;
      stepsGroup.add(lampStem);
      const lampGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), sharedWarmLobbyMat);
      lampGlobe.position.set(cx, newelH + 1.88, newelZ);
      lampGlobe.castShadow = false;
      stepsGroup.add(lampGlobe);
    }

    // 5. Sleek Intermediate Bronze Stair Handrails for Wide Monumental Staircases
    if (width >= 10.0 && numSteps >= 4) {
      const railCount = width >= 36 ? 4 : width >= 20 ? 3 : 2;
      for (let i = 1; i <= railCount; i++) {
        const rx = -width * 0.5 + (i / (railCount + 1)) * width;
        const groundAtRx = typeof matsArg.sidewalkYAtLocalX === "function" ? matsArg.sidewalkYAtLocalX(rx) : 0.0;
        const clampedBotY = Math.max(stepRise, Math.min(totalRise - stepRise, groundAtRx + stepRise));
        const runFrac = Math.max(0.25, Math.min(1.0, (totalRise - clampedBotY) / Math.max(0.2, totalRise - stepRise)));
        const zBot = landingDepth + runFrac * (totalRun - stepDepth * 0.4);
        const pTop = new THREE.Vector3(rx, totalRise + 0.92, landingDepth);
        const pBot = new THREE.Vector3(rx, clampedBotY + 0.88, zBot);
        addRibStrut(stepsGroup, pTop, pBot, 0.065, 0.065, bronzeMat, false, bronzeTint);
        for (const f of [0.05, 0.5, 0.95]) {
          const pz = landingDepth + f * (zBot - landingDepth);
          const pyBase = totalRise * (1 - f) + clampedBotY * f;
          addTintedBox(stepsGroup, 0.06, 0.92, 0.06, pyBase - 0.1, bronzeMat, rx, pz, bronzeTint, false);
        }
      }
    }

    // 6. Carved Stone/Bronze Portal Surround(s), Tall Ornate Double Bronze Doors & Glowing Fanlights
    if (!matsArg.skipPortals) {
      const doorH = portalHeight;
      const pz = portalZ;
      for (let p = 0; p < portalCount; p++) {
        const px = (p - (portalCount - 1) * 0.5) * portalSpacing;
        const jambW = 0.68;
        const jambD = 1.05;

        addTintedBox(stepsGroup, jambW, doorH + 0.5, jambD, totalRise, portalMat, px - portalWidth * 0.5 - jambW * 0.5, pz + jambD * 0.5, portalTint, true);
        addTintedBox(stepsGroup, jambW, doorH + 0.5, jambD, totalRise, portalMat, px + portalWidth * 0.5 + jambW * 0.5, pz + jambD * 0.5, portalTint, true);
        addTintedBox(stepsGroup, jambW + 0.22, 0.28, jambD + 0.16, totalRise + doorH - 0.1, portalMat, px - portalWidth * 0.5 - jambW * 0.5, pz + jambD * 0.5, portalTint, false);
        addTintedBox(stepsGroup, jambW + 0.22, 0.28, jambD + 0.16, totalRise + doorH - 0.1, portalMat, px + portalWidth * 0.5 + jambW * 0.5, pz + jambD * 0.5, portalTint, false);

        const doorZ = pz + 0.42;
        addTintedBox(stepsGroup, portalWidth + 0.06, doorH, 0.22, totalRise, bronzeMat, px, doorZ, bronzeTint, true);
        addTintedBox(stepsGroup, 0.14, doorH, 0.12, totalRise, bronzeMat, px, doorZ + 0.11, bronzeTint, false);
        const leafW = portalWidth * 0.5 - 0.24;
        for (const side of [-1, 1]) {
          const lx = px + side * (portalWidth * 0.25);
          addTintedBox(stepsGroup, leafW, 0.34, 0.08, totalRise + 0.05, bronzeMat, lx, doorZ + 0.12, bronzeTint, false);
          for (let row = 0; row < 3; row++) {
            const cy = totalRise + 0.65 + row * ((doorH - 1.1) / 3);
            const ch = (doorH - 1.45) / 3;
            addTintedBox(stepsGroup, leafW - 0.16, ch, 0.07, cy, bronzeMat, lx, doorZ + 0.11, bronzeTint, false);
            if (row === 2 && matsArg.doorVisionGlass !== false) {
              addTintedBox(stepsGroup, leafW - 0.34, ch * 0.72, 0.04, cy + ch * 0.14, sharedWarmLobbyMat, lx, doorZ + 0.145, null, false);
            }
          }
          addTintedBox(stepsGroup, 0.07, 0.62, 0.11, totalRise + 1.05, bronzeMat, px + side * 0.24, doorZ + 0.16, bronzeTint, false);
        }
        addTintedBox(stepsGroup, portalWidth + 0.24, 0.24, 0.42, totalRise + doorH - 0.06, bronzeMat, px, doorZ + 0.08, bronzeTint, false);

        const transY = totalRise + doorH + 0.14;
        if (archStyle === "semicircular") {
          const rFan = portalWidth * 0.5;
          const fanGlow = new THREE.Mesh(makeSemicircularArchGeo(rFan, 0, 0.14), sharedWarmLobbyMat);
          fanGlow.position.set(px, transY, pz + 0.34);
          fanGlow.castShadow = false;
          stepsGroup.add(fanGlow);
          const fanGlass = new THREE.Mesh(makeSemicircularArchGeo(rFan, 0, 0.05), sharedPortalGlassMat);
          fanGlass.position.set(px, transY, pz + 0.46);
          fanGlass.castShadow = false;
          stepsGroup.add(fanGlass);
          const stoneArch = new THREE.Mesh(makeSemicircularArchGeo(rFan + jambW, rFan - 0.04, jambD + 0.12), portalMat);
          stoneArch.position.set(px, transY, pz + jambD * 0.5);
          if (portalTint !== null) stoneArch.userData.tintColor = portalTint;
          stoneArch.castShadow = true;
          stepsGroup.add(stoneArch);
          addTintedBox(stepsGroup, 0.55, 0.85, jambD + 0.28, transY + rFan - 0.12, portalMat, px, pz + jambD * 0.52, portalTint, false);
          const innerRing = new THREE.Mesh(makeSemicircularArchGeo(rFan * 0.52, rFan * 0.44, 0.14), bronzeMat);
          innerRing.position.set(px, transY, pz + 0.50);
          if (bronzeTint !== null) innerRing.userData.tintColor = bronzeTint;
          stepsGroup.add(innerRing);
          for (let sp = 1; sp <= 5; sp++) {
            const a = (sp / 6) * Math.PI;
            addRibStrut(
              stepsGroup,
              new THREE.Vector3(px, transY, pz + 0.50),
              new THREE.Vector3(px + Math.cos(a) * rFan, transY + Math.sin(a) * rFan, pz + 0.50),
              0.075,
              0.10,
              bronzeMat,
              false,
              bronzeTint
            );
          }
        } else if (archStyle === "pointed") {
          const halfW = portalWidth * 0.5;
          const archH = halfW * 1.38;
          const pGlow = new THREE.Mesh(makePointedArchGeo(halfW, archH, 0, 0.14), sharedWarmLobbyMat);
          pGlow.position.set(px, transY, pz + 0.34);
          pGlow.castShadow = false;
          stepsGroup.add(pGlow);
          const pGlass = new THREE.Mesh(makePointedArchGeo(halfW, archH, 0, 0.05), sharedPortalGlassMat);
          pGlass.position.set(px, transY, pz + 0.46);
          pGlass.castShadow = false;
          stepsGroup.add(pGlass);
          const outerGoth = new THREE.Mesh(makePointedArchGeo(halfW, archH, jambW * 1.1, jambD + 0.15), portalMat);
          outerGoth.position.set(px, transY, pz + jambD * 0.52);
          if (portalTint !== null) outerGoth.userData.tintColor = portalTint;
          outerGoth.castShadow = true;
          stepsGroup.add(outerGoth);
          const innerGoth = new THREE.Mesh(makePointedArchGeo(halfW * 0.86, archH * 0.86, 0.24, jambD * 0.65), portalMat);
          innerGoth.position.set(px, transY, pz + jambD * 0.35);
          if (portalTint !== null) innerGoth.userData.tintColor = portalTint;
          stepsGroup.add(innerGoth);
          for (const fx of [-halfW * 0.42, 0, halfW * 0.42]) {
            const mh = fx === 0 ? archH * 0.92 : archH * 0.62;
            addTintedBox(stepsGroup, 0.09, mh, 0.12, transY, bronzeMat, px + fx, pz + 0.50, bronzeTint, false);
          }
          const trefoil = new THREE.Mesh(new THREE.TorusGeometry(halfW * 0.26, 0.065, 6, 14), bronzeMat);
          trefoil.position.set(px, transY + archH * 0.54, pz + 0.52);
          if (bronzeTint !== null) trefoil.userData.tintColor = bronzeTint;
          stepsGroup.add(trefoil);
        } else {
          const transH = 1.65;
          addTintedBox(stepsGroup, portalWidth, transH, 0.14, transY, sharedWarmLobbyMat, px, pz + 0.34, null, false);
          addTintedBox(stepsGroup, portalWidth, transH, 0.05, transY, sharedPortalGlassMat, px, pz + 0.46, null, false);
          for (let m = 1; m <= 3; m++) {
            const mx = px - portalWidth * 0.5 + (m / 4) * portalWidth;
            addTintedBox(stepsGroup, 0.09, transH, 0.14, transY, bronzeMat, mx, pz + 0.50, bronzeTint, false);
          }
          addTintedBox(stepsGroup, portalWidth + jambW * 2 + 0.45, 0.62, jambD + 0.25, transY + transH, portalMat, px, pz + jambD * 0.55, portalTint, true);
        }
      }
    }

    return stepsGroup;
  }

  return {
    rootGroup,
    nightEmissives,
    streetDetailBuckets,
    mats,
    textures,
    // Convenience aliases matching existing heroLandmarks.js naming
    sharedPortalStoneMat,
    sharedWarmLobbyMat,
    sharedPortalGlassMat,
    // Grounding & coordinate helpers
    sampleTerrain,
    sampleSidewalk,
    sampleLocalGroundY,
    latLonToLocal,
    placeAt,
    // Core geometry builders
    addBox,
    addTintedBox,
    addCyl,
    addPolyExtrude,
    addLoftedPrism,
    addParapetRim,
    addRibStrut,
    makeSemicircularArchGeo,
    makePointedArchGeo,
    // Foundation & portal builders
    addFoundationApron,
    addFoundationCylApron,
    addFoundationShapeApron,
    addGrandRevolvingPortal,
    addClassicalMonumentSteps,
    // Complex curved & diagrid builders
    addCurvedGlassWall,
    addDiagridPanel,
    // Material & texture factories bound cleanly for convenience
    makeFacadeTexture,
    makeFacadePbrMap,
    createImperfectGlassMaterial,
    createWeatheredStoneMaterial,
    createPatinaMetalMaterial,
    batchLandmarkByMaterial,
    finalizeLandmarkGroup,
  };
}
