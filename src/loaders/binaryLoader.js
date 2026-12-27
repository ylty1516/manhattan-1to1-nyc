import * as THREE from "three";

let releasedCpuBytes = 0;
let scheduledCpuReleaseBytes = 0;

/**
 * Returns total approximate CPU BufferAttribute bytes actually released via onUpload hooks.
 */
export function getReleasedCpuBytes() {
  return releasedCpuBytes;
}

/**
 * Returns total approximate CPU BufferAttribute bytes scheduled for post-upload release.
 */
export function getScheduledCpuReleaseBytes() {
  return scheduledCpuReleaseBytes;
}

function attachCpuRelease(attr) {
  const byteLen = attr && attr.array ? attr.array.byteLength : 0;
  scheduledCpuReleaseBytes += byteLen;
  let released = false;
  function releaseAttrCpu() {
    if (released) return;
    released = true;
    // Safe in Three.js r172 WebGLAttributes: static buffers are never re-read by draw/get/remove.
    // Captures only primitives (byteLen, released) so the shared ArrayBuffer can be GC'd cleanly.
    this.array = null;
    releasedCpuBytes += byteLen;
  }
  attr.onUpload(releaseAttrCpu);
  return attr;
}

/**
 * Parse precompiled NYC1 / NYC2 binary BufferGeometry files (0x4E594331 / 0x4E594332).
 * Supports position, Int8 normalized normals, UVs, Uint8 vertex colors, and Uint8x4 aMeta
 * (used by 16-archetype Manhattan building chunks, 1:1 LION roads, medians, and plazas).
 * Zero JSON parsing overhead — binds typed arrays directly to GPU buffers!
 * Optional precomputedBbox ([minX, minY, minZ, maxX, maxY, maxZ]) avoids O(N) CPU bounds scan
 * during progressive background chunk streaming.
 * Optional options: `{ releaseCpuAfterUpload: false }` — when true, attaches `onUpload` hooks
 * on every BufferAttribute to null `this.array` after initial WebGL upload (reclaiming CPU heap).
 */
export async function loadBinaryGeometry(url, precomputedBbox = null, options = null) {
  const releaseCpu = Boolean(options && options.releaseCpuAfterUpload === true);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 16) return new THREE.BufferGeometry();
  const dv = new DataView(buf);

  const magic = dv.getUint32(0, true);
  const isV2 = magic === 0x4e594332;
  if (magic !== 0x4e594331 && !isV2) throw new Error(`Invalid binary mesh magic in ${url}`);

  const vc = dv.getUint32(4, true);
  const flags = dv.getUint32(8, true);
  const hasUv = (flags & 1) !== 0;
  const hasCol = (flags & 2) !== 0;
  const hasMeta = (flags & 4) !== 0;

  const geo = new THREE.BufferGeometry();
  if (vc === 0) return geo;

  const bindAttr = (name, attr) => {
    if (releaseCpu) attachCpuRelease(attr);
    geo.setAttribute(name, attr);
  };

  let off = 16;
  const pos = new Float32Array(buf, off, vc * 3);
  off += vc * 3 * 4;
  bindAttr("position", new THREE.BufferAttribute(pos, 3));

  if (isV2) {
    const nrm = new Int8Array(buf, off, vc * 3);
    off += (vc * 3 + 3) & ~3;
    bindAttr("normal", new THREE.BufferAttribute(nrm, 3, true));
  } else {
    const nrm = new Float32Array(buf, off, vc * 3);
    off += vc * 3 * 4;
    bindAttr("normal", new THREE.BufferAttribute(nrm, 3));
  }

  if (hasUv) {
    const uv = new Float32Array(buf, off, vc * 2);
    off += vc * 2 * 4;
    bindAttr("uv", new THREE.BufferAttribute(uv, 2));
  }

  if (hasCol) {
    const col = new Uint8Array(buf, off, vc * 3);
    off += (vc * 3 + 3) & ~3;
    bindAttr("color", new THREE.BufferAttribute(col, 3, true));
  }

  if (hasMeta) {
    if (isV2) {
      const meta = new Uint8Array(buf, off, vc * 4);
      off += vc * 4;
      bindAttr("aMeta", new THREE.BufferAttribute(meta, 4, true));
    } else {
      const meta = new Float32Array(buf, off, vc * 4);
      off += vc * 4 * 4;
      bindAttr("aMeta", new THREE.BufferAttribute(meta, 4));
    }
  }

  if (Array.isArray(precomputedBbox) && precomputedBbox.length === 6) {
    const min = new THREE.Vector3(precomputedBbox[0], precomputedBbox[1], precomputedBbox[2]);
    const max = new THREE.Vector3(precomputedBbox[3], precomputedBbox[4], precomputedBbox[5]);
    geo.boundingBox = new THREE.Box3(min, max);
    geo.boundingSphere = new THREE.Sphere();
    geo.boundingBox.getBoundingSphere(geo.boundingSphere);
  } else {
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
  if (releaseCpu) {
    geo.userData.releaseCpuAfterUpload = true;
    geo.userData.cpuPositionReleased = true;
  } else if (geo.attributes.position) {
    geo.userData.gpuUploaded = false;
    geo.attributes.position.onUpload(() => {
      geo.userData.gpuUploaded = true;
    });
  }
  return geo;
}

/**
 * Safely disables Three.js CPU raycasting on a mesh whose BufferGeometry had its
 * CPU typed arrays released after WebGL upload, preventing null-array crashes.
 */
export function disableRaycastIfReleased(mesh) {
  if (mesh && mesh.geometry && mesh.geometry.userData && mesh.geometry.userData.cpuPositionReleased) {
    mesh.raycast = () => {};
  }
  return mesh;
}

/**
 * Explicitly nulls CPU typed arrays on a BufferGeometry whose buffers are already uploaded to GPU.
 * Safe to call after downstream CPU consumers (e.g., streetFurniture reading sidewalksGeo) complete.
 */
export function releaseGeometryCpuArrays(geo) {
  if (!geo || !geo.attributes) return 0;
  // Never null CPU typed arrays before Three.js uploads the VBO (e.g., aerial-hidden sidewalksGeo)!
  if (geo.userData && geo.userData.gpuUploaded === false) {
    for (const key of Object.keys(geo.attributes)) {
      const attr = geo.attributes[key];
      if (attr && attr.array) {
        attachCpuRelease(attr);
      }
    }
    geo.userData.releaseCpuAfterUpload = true;
    geo.userData.cpuPositionReleased = true;
    return 0;
  }
  let freed = 0;
  for (const key of Object.keys(geo.attributes)) {
    const attr = geo.attributes[key];
    if (attr && attr.array) {
      const bytes = attr.array.byteLength || 0;
      freed += bytes;
      attr.array = null;
      releasedCpuBytes += bytes;
    }
  }
  if (geo.userData) {
    geo.userData.cpuPositionReleased = true;
  }
  return freed;
}

/**
 * Load flat packed Float32Array instance binary files
 * (trees.bin stride 5, rooftops.bin stride 6, street_props.bin stride 5 [kinds 0..9], ped_paths.bin stride 6).
 * Gracefully returns an empty buffer if the asset is missing or empty.
 */
export async function loadFloat32Instances(url, stride = 5) {
  try {
    const res = await fetch(url);
    if (!res.ok) return { data: new Float32Array(0), count: 0 };
    const buf = await res.arrayBuffer();
    if (buf.byteLength < stride * 4) return { data: new Float32Array(0), count: 0 };
    const data = new Float32Array(buf);
    return { data, count: Math.floor(data.length / stride) };
  } catch {
    return { data: new Float32Array(0), count: 0 };
  }
}

/**
 * Load precompiled Manhattan directed LION traffic road graph (traffic_graph.json).
 * Schema: {
 *   nodes: [[x, z, hasSignal], ...],
 *   edges: [[fromIdx, toIdx, halfW, isMajor, axis, ptsFlat, lanes, isOneWay], ...]
 * }
 * Gracefully returns null if unavailable or malformed.
 */
export async function loadTrafficGraph(url = "/data/traffic_graph.json") {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || !Array.isArray(json.nodes) || !Array.isArray(json.edges)) return null;
    return json;
  } catch {
    return null;
  }
}

/**
 * Load 1:1 Manhattan Terrain Elevation Grid for instant O(1) ground sampling
 */
export async function loadTerrainGrid(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  const xMin = dv.getFloat32(0, true);
  const zMin = dv.getFloat32(4, true);
  const step = dv.getFloat32(8, true);
  const nx = dv.getUint32(12, true);
  const nz = dv.getUint32(16, true);
  const maxElev = dv.getFloat32(20, true);
  const grid = new Float32Array(buf, 24, nx * nz);

  function sample(x, z) {
    const fx = (x - xMin) / step;
    const fz = (z - zMin) / step;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 1.8;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const i00 = iz * nx + ix;
    const h00 = grid[i00];
    const h10 = grid[i00 + 1];
    const h01 = grid[i00 + nx];
    const h11 = grid[i00 + nx + 1];
    if (tz >= tx) {
      return h00 + (h01 - h00) * tz + (h11 - h01) * tx;
    }
    return h00 + (h10 - h00) * tx + (h11 - h10) * tz;
  }

  return { xMin, zMin, step, nx, nz, maxElev, grid, sample };
}
