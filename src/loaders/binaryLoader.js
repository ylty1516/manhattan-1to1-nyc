import * as THREE from "three";

let releasedCpuBytes = 0;
let scheduledCpuReleaseBytes = 0;
let nyc3FilesLoaded = 0;

/**
 * Returns total approximate CPU BufferAttribute/Index bytes actually released via deferred onUpload hooks.
 */
export function getReleasedCpuBytes() {
  return releasedCpuBytes;
}

/**
 * Returns total approximate CPU BufferAttribute/Index bytes scheduled for post-upload release.
 */
export function getScheduledCpuReleaseBytes() {
  return scheduledCpuReleaseBytes;
}

/**
 * Returns how many indexed/meshopt-optimized NYC3 binaries have been loaded.
 */
export function getNyc3LoadedCount() {
  return nyc3FilesLoaded;
}

/**
 * Schedules ONE deferred geometry-wide CPU typed-array release right after WebGL2 finishes uploading
 * the first draw call's active attributes. Nulls EVERY attribute AND `geo.index` (including unused
 * attributes like `color` or `uv` whose shaders omit them) so NO typed-array view pins the shared
 * fetch `ArrayBuffer` in V8 Heap!
 */
function attachGeometryCpuRelease(geo) {
  if (!geo || !geo.attributes) return;
  const targets = [];
  let totalBytes = 0;
  for (const key of Object.keys(geo.attributes)) {
    const attr = geo.attributes[key];
    if (attr && attr.array) {
      targets.push(attr);
      totalBytes += attr.array.byteLength || 0;
    }
  }
  if (geo.index && geo.index.array) {
    targets.push(geo.index);
    totalBytes += geo.index.array.byteLength || 0;
  }
  if (targets.length === 0) return;

  scheduledCpuReleaseBytes += totalBytes;
  let released = false;
  function releaseAll() {
    if (released) return;
    released = true;
    for (let i = 0; i < targets.length; i++) {
      const a = targets[i];
      if (a && a.array) {
        releasedCpuBytes += a.array.byteLength || 0;
        a.array = null;
      }
    }
    if (geo.userData) geo.userData.cpuPositionReleased = true;
  }

  const triggerAttr = geo.attributes.position || targets[0];
  triggerAttr.onUpload(() => {
    // Wait until the current draw call finishes uploading any sibling attributes & index buffer.
    if (typeof setTimeout === "function") setTimeout(releaseAll, 0);
    else queueMicrotask(releaseAll);
  });
  geo.userData.releaseCpuAfterUpload = true;
  geo.userData.cpuPositionReleased = true;
}

/**
 * Parse precompiled NYC1 / NYC2 / NYC3 binary BufferGeometry files
 * (`0x4E594331`, `0x4E594332`, `0x4E594333` meshoptimizer-deduplicated indexed format).
 * Supports position, Int8 normalized normals, UVs, Uint8 vertex colors, Uint8x4 aMeta,
 * and Uint16 / Uint32 indexed triangle lists.
 */
export async function loadBinaryGeometry(url, precomputedBbox = null, options = null) {
  const releaseCpu = Boolean(options && options.releaseCpuAfterUpload === true);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 16) return new THREE.BufferGeometry();
  const dv = new DataView(buf);

  const magic = dv.getUint32(0, true);
  const isV3 = magic === 0x4e594333;
  const isV2 = magic === 0x4e594332;
  if (magic !== 0x4e594331 && !isV2 && !isV3) {
    throw new Error(`Invalid binary mesh magic in ${url}`);
  }

  const geo = new THREE.BufferGeometry();
  if (isV3) {
    if (buf.byteLength < 20) return geo;
    const vc = dv.getUint32(4, true);
    const ic = dv.getUint32(8, true);
    const flags = dv.getUint32(12, true);
    const hasUv = (flags & 1) !== 0;
    const hasCol = (flags & 2) !== 0;
    const hasMeta = (flags & 4) !== 0;
    const idxIsU16 = (flags & 8) !== 0;
    if (vc === 0 || ic === 0) return geo;

    let off = 20;
    const pos = new Float32Array(buf, off, vc * 3);
    off += vc * 3 * 4;
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));

    const nrm = new Int8Array(buf, off, vc * 3);
    off += (vc * 3 + 3) & ~3;
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));

    if (hasUv) {
      const uv = new Float32Array(buf, off, vc * 2);
      off += vc * 2 * 4;
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }

    if (hasCol) {
      const col = new Uint8Array(buf, off, vc * 3);
      off += (vc * 3 + 3) & ~3;
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    }

    if (hasMeta) {
      const meta = new Uint8Array(buf, off, vc * 4);
      off += vc * 4;
      geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4, true));
    }

    const idxArr = idxIsU16
      ? new Uint16Array(buf, off, ic)
      : new Uint32Array(buf, off, ic);
    geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
    geo.userData.isNyc3 = true;
    nyc3FilesLoaded++;
  } else {
    const vc = dv.getUint32(4, true);
    const flags = dv.getUint32(8, true);
    const hasUv = (flags & 1) !== 0;
    const hasCol = (flags & 2) !== 0;
    const hasMeta = (flags & 4) !== 0;
    if (vc === 0) return geo;

    let off = 16;
    const pos = new Float32Array(buf, off, vc * 3);
    off += vc * 3 * 4;
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));

    if (isV2) {
      const nrm = new Int8Array(buf, off, vc * 3);
      off += (vc * 3 + 3) & ~3;
      geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    } else {
      const nrm = new Float32Array(buf, off, vc * 3);
      off += vc * 3 * 4;
      geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    }

    if (hasUv) {
      const uv = new Float32Array(buf, off, vc * 2);
      off += vc * 2 * 4;
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    }

    if (hasCol) {
      const col = new Uint8Array(buf, off, vc * 3);
      off += (vc * 3 + 3) & ~3;
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    }

    if (hasMeta) {
      if (isV2) {
        const meta = new Uint8Array(buf, off, vc * 4);
        off += vc * 4;
        geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4, true));
      } else {
        const meta = new Float32Array(buf, off, vc * 4);
        off += vc * 4 * 4;
        geo.setAttribute("aMeta", new THREE.BufferAttribute(meta, 4));
      }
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
    attachGeometryCpuRelease(geo);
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
 * Also frees `geo.index` so the underlying shared ArrayBuffer is released immediately by V8 GC!
 */
export function releaseGeometryCpuArrays(geo) {
  if (!geo || !geo.attributes) return 0;
  if (geo.userData && geo.userData.gpuUploaded === false) {
    attachGeometryCpuRelease(geo);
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
  if (geo.index && geo.index.array) {
    const bytes = geo.index.array.byteLength || 0;
    freed += bytes;
    geo.index.array = null;
    releasedCpuBytes += bytes;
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
