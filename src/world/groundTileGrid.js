import * as THREE from "three";

/**
 * Zero-disk-bloat runtime 2D spatial grid tiling for island-wide static ground BufferGeometries
 * (`road_markings.bin`, `sidewalks.bin`, `land.bin`, `roads.bin`, `parks.bin`, `medians.bin`).
 *
 * - Shares exact original vertex `BufferAttribute` references across `fullMesh` and every cell mesh
 *   so Three.js r172 WebGLAttributes reuses the existing GPU VBOs (**0 extra vertex VRAM**).
 * - Adds ONE compact shared `Uint32Array` index buffer across all non-empty cells (`cellSize = 450m`),
 *   giving each cell tight 3D vertex bounds (`subGeo.boundingBox` / `boundingSphere` + `bboxXZ`).
 * - Releases the shared index CPU typed array right after GPU upload when `releaseIndexCpu: true`
 *   (or manually via `releaseIndexCpu()` for `sidewalksGeo` after `streetFurniture` consumes CPU verts).
 * - Does NOT mutate any vertex buffer in `geo`, preserving 100% CPU readability for downstream consumers.
 */
export function createTiledGroundLayer(name, geo, mat, options = {}) {
  const cellSize = Number.isFinite(options.cellSize) && options.cellSize >= 50 ? options.cellSize : 450;
  const receiveShadow = options.receiveShadow !== undefined ? Boolean(options.receiveShadow) : true;
  const castShadow = options.castShadow !== undefined ? Boolean(options.castShadow) : false;
  const renderOrder = Number.isFinite(options.renderOrder) ? options.renderOrder : 0;
  const allowRaycast = Boolean(options.allowRaycast);
  const shouldAutoReleaseIndex =
    options.releaseIndexCpu !== undefined ? Boolean(options.releaseIndexCpu) : !allowRaycast;

  const group = new THREE.Group();
  group.name = `${name}_TiledGroup`;
  group.matrixAutoUpdate = false;
  group.updateMatrix();

  const fullMesh = new THREE.Mesh(geo, mat);
  fullMesh.name = name;
  fullMesh.receiveShadow = receiveShadow;
  fullMesh.castShadow = castShadow;
  fullMesh.renderOrder = renderOrder;
  if (!allowRaycast) fullMesh.raycast = () => {};
  fullMesh.matrixAutoUpdate = false;
  fullMesh.updateMatrix();
  group.add(fullMesh);

  const cellMeshes = [];
  let layerVisible = true;
  let sharedIndex = null;
  let indexReleased = false;

  const posAttr = geo?.getAttribute?.("position");
  const posArr = posAttr?.array;
  const srcIdx = geo?.index?.array || null;
  const triTotal = srcIdx ? Math.floor(srcIdx.length / 3) : posAttr ? Math.floor(posAttr.count / 3) : 0;
  const hasGeometry = Boolean(posAttr && posArr && triTotal >= 1000);

  function releaseIndexCpuNow() {
    if (indexReleased || !sharedIndex) return 0;
    if (!sharedIndex.array) {
      indexReleased = true;
      return 0;
    }
    const bytes = sharedIndex.array.byteLength;
    sharedIndex.array = null;
    indexReleased = true;
    return bytes;
  }

  if (hasGeometry) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const minX = bb.min.x;
    const maxX = bb.max.x;
    const minZ = bb.min.z;
    const maxZ = bb.max.z;

    const nx = Math.max(1, Math.ceil((maxX - minX) / cellSize));
    const nz = Math.max(1, Math.ceil((maxZ - minZ) / cellSize));
    const gridCount = nx * nz;
    const invCell = 1.0 / cellSize;

    const triCount = triTotal;
    const triCell = new Uint32Array(triCount);
    const cellCounts = new Uint32Array(gridCount);

    // Per-cell tight 3D vertex bounds (lazily initialized on first triangle inside cell)
    const cMinX = new Float32Array(gridCount);
    const cMaxX = new Float32Array(gridCount);
    const cMinY = new Float32Array(gridCount);
    const cMaxY = new Float32Array(gridCount);
    const cMinZ = new Float32Array(gridCount);
    const cMaxZ = new Float32Array(gridCount);
    cMinX.fill(Infinity);
    cMaxX.fill(-Infinity);
    cMinY.fill(Infinity);
    cMaxY.fill(-Infinity);
    cMinZ.fill(Infinity);
    cMaxZ.fill(-Infinity);

    // Pass 1: assign each triangle (supports indexed NYC3 & non-indexed NYC1/NYC2!) to its centroid cell
    for (let t = 0; t < triCount; t++) {
      const i0 = srcIdx ? srcIdx[t * 3] : t * 3;
      const i1 = srcIdx ? srcIdx[t * 3 + 1] : t * 3 + 1;
      const i2 = srcIdx ? srcIdx[t * 3 + 2] : t * 3 + 2;
      const b0 = i0 * 3;
      const b1 = i1 * 3;
      const b2 = i2 * 3;
      const x0 = posArr[b0];
      const y0 = posArr[b0 + 1];
      const z0 = posArr[b0 + 2];
      const x1 = posArr[b1];
      const y1 = posArr[b1 + 1];
      const z1 = posArr[b1 + 2];
      const x2 = posArr[b2];
      const y2 = posArr[b2 + 1];
      const z2 = posArr[b2 + 2];

      const cx = (x0 + x1 + x2) * (1.0 / 3.0);
      const cz = (z0 + z1 + z2) * (1.0 / 3.0);
      let ix = Math.floor((cx - minX) * invCell);
      let iz = Math.floor((cz - minZ) * invCell);
      if (ix < 0) ix = 0;
      else if (ix >= nx) ix = nx - 1;
      if (iz < 0) iz = 0;
      else if (iz >= nz) iz = nz - 1;

      const cid = iz * nx + ix;
      triCell[t] = cid;
      cellCounts[cid]++;

      if (x0 < cMinX[cid]) cMinX[cid] = x0;
      if (x0 > cMaxX[cid]) cMaxX[cid] = x0;
      if (x1 < cMinX[cid]) cMinX[cid] = x1;
      if (x1 > cMaxX[cid]) cMaxX[cid] = x1;
      if (x2 < cMinX[cid]) cMinX[cid] = x2;
      if (x2 > cMaxX[cid]) cMaxX[cid] = x2;

      if (y0 < cMinY[cid]) cMinY[cid] = y0;
      if (y0 > cMaxY[cid]) cMaxY[cid] = y0;
      if (y1 < cMinY[cid]) cMinY[cid] = y1;
      if (y1 > cMaxY[cid]) cMaxY[cid] = y1;
      if (y2 < cMinY[cid]) cMinY[cid] = y2;
      if (y2 > cMaxY[cid]) cMaxY[cid] = y2;

      if (z0 < cMinZ[cid]) cMinZ[cid] = z0;
      if (z0 > cMaxZ[cid]) cMaxZ[cid] = z0;
      if (z1 < cMinZ[cid]) cMinZ[cid] = z1;
      if (z1 > cMaxZ[cid]) cMaxZ[cid] = z1;
      if (z2 < cMinZ[cid]) cMinZ[cid] = z2;
      if (z2 > cMaxZ[cid]) cMaxZ[cid] = z2;
    }

    // Prefix-sum vertex offsets across non-empty cells
    const cellOffsets = new Uint32Array(gridCount);
    const cellCursor = new Uint32Array(gridCount);
    let runningVert = 0;
    const activeCells = [];
    for (let cid = 0; cid < gridCount; cid++) {
      const cnt = cellCounts[cid];
      if (cnt === 0) continue;
      cellOffsets[cid] = runningVert;
      cellCursor[cid] = runningVert;
      const iz = Math.floor(cid / nx);
      const ix = cid - iz * nx;
      activeCells.push({
        cid,
        ix,
        iz,
        startVert: runningVert,
        vertCount: cnt * 3,
        minX: cMinX[cid],
        maxX: cMaxX[cid],
        minY: cMinY[cid],
        maxY: cMaxY[cid],
        minZ: cMinZ[cid],
        maxZ: cMaxZ[cid],
      });
      runningVert += cnt * 3;
    }

    // Pass 2: scatter triangle vertex indices into ONE shared Uint32Array index buffer
    const idxArr = new Uint32Array(triCount * 3);
    for (let t = 0; t < triCount; t++) {
      const cid = triCell[t];
      const o = cellCursor[cid];
      if (srcIdx) {
        idxArr[o] = srcIdx[t * 3];
        idxArr[o + 1] = srcIdx[t * 3 + 1];
        idxArr[o + 2] = srcIdx[t * 3 + 2];
      } else {
        const v0 = t * 3;
        idxArr[o] = v0;
        idxArr[o + 1] = v0 + 1;
        idxArr[o + 2] = v0 + 2;
      }
      cellCursor[cid] = o + 3;
    }

    sharedIndex = new THREE.BufferAttribute(idxArr, 1);
    sharedIndex.userData = sharedIndex.userData || {};
    sharedIndex.userData.gpuUploaded = false;
    sharedIndex.onUpload(function () {
      sharedIndex.userData.gpuUploaded = true;
      if (shouldAutoReleaseIndex && !indexReleased) {
        this.array = null;
        indexReleased = true;
      }
    });

    // If `geo` already had an index buffer (NYC3!), replace it with `sharedIndex` so Three.js
    // never uploads two duplicate island-wide index buffers into GPU VRAM (fullMesh still draws all tris!).
    if (geo.index) {
      geo.setIndex(sharedIndex);
    }

    const attrKeys = Object.keys(geo.attributes);
    for (let i = 0; i < activeCells.length; i++) {
      const cell = activeCells[i];
      const subGeo = new THREE.BufferGeometry();
      for (let k = 0; k < attrKeys.length; k++) {
        const key = attrKeys[k];
        subGeo.setAttribute(key, geo.attributes[key]);
      }
      subGeo.setIndex(sharedIndex);
      subGeo.setDrawRange(cell.startVert, cell.vertCount);

      const box = new THREE.Box3(
        new THREE.Vector3(cell.minX, cell.minY, cell.minZ),
        new THREE.Vector3(cell.maxX, cell.maxY, cell.maxZ)
      );
      subGeo.boundingBox = box;
      subGeo.boundingSphere = new THREE.Sphere();
      box.getBoundingSphere(subGeo.boundingSphere);

      const cellMesh = new THREE.Mesh(subGeo, mat);
      cellMesh.name = `${name}_Cell_${cell.ix}_${cell.iz}`;
      cellMesh.receiveShadow = receiveShadow;
      cellMesh.castShadow = castShadow;
      cellMesh.renderOrder = renderOrder;
      cellMesh.frustumCulled = true;
      if (!allowRaycast) cellMesh.raycast = () => {};
      cellMesh.matrixAutoUpdate = false;
      cellMesh.updateMatrix();
      cellMesh.visible = false;
      cellMesh.userData.bboxXZ = [cell.minX, cell.maxX, cell.minZ, cell.maxZ];
      cellMeshes.push(cellMesh);
      group.add(cellMesh);
    }
  }

  let lastUseFull = true;
  let lastVisibleCells = 0;

  function setLayerVisible(vis) {
    layerVisible = Boolean(vis);
    if (!layerVisible) {
      group.visible = false;
    } else if (!group.visible) {
      group.visible = true;
    }
  }

  function updateCulling(refX, refZ, maxDist, useFullMesh) {
    if (!layerVisible) {
      if (group.visible) group.visible = false;
      lastVisibleCells = 0;
      return 0;
    }
    if (!group.visible) group.visible = true;

    const wantFull = Boolean(useFullMesh) || cellMeshes.length === 0;
    if (wantFull) {
      if (!fullMesh.visible) fullMesh.visible = true;
      if (!lastUseFull) {
        for (let i = 0; i < cellMeshes.length; i++) {
          if (cellMeshes[i].visible) cellMeshes[i].visible = false;
        }
      }
      lastUseFull = true;
      lastVisibleCells = 0;
      return 1;
    }

    if (fullMesh.visible) fullMesh.visible = false;
    lastUseFull = false;

    const maxDistSq = Number.isFinite(maxDist) ? maxDist * maxDist : Infinity;
    let visCount = 0;
    for (let i = 0; i < cellMeshes.length; i++) {
      const m = cellMeshes[i];
      const b = m.userData.bboxXZ;
      const dx = refX < b[0] ? b[0] - refX : refX > b[1] ? refX - b[1] : 0.0;
      const dz = refZ < b[2] ? b[2] - refZ : refZ > b[3] ? refZ - b[3] : 0.0;
      const show = dx * dx + dz * dz <= maxDistSq;
      if (m.visible !== show) m.visible = show;
      if (show) visCount++;
    }
    lastVisibleCells = visCount;
    return visCount;
  }

  function getStats() {
    return {
      name,
      tiled: cellMeshes.length > 0,
      totalCells: cellMeshes.length,
      visibleCells: lastVisibleCells,
      usingFullMesh: lastUseFull,
      indexReleased,
    };
  }

  function setCastShadow(enabled) {
    const cast = Boolean(enabled);
    if (fullMesh.castShadow !== cast) fullMesh.castShadow = cast;
    for (let i = 0; i < cellMeshes.length; i++) {
      if (cellMeshes[i].castShadow !== cast) cellMeshes[i].castShadow = cast;
    }
  }

  return {
    group,
    fullMesh,
    cellMeshes,
    setLayerVisible,
    setCastShadow,
    updateCulling,
    releaseIndexCpu: () => {
      // Only free CPU index buffer once WebGL has actually uploaded it (avoid null array upload crash!)
      if (sharedIndex?.userData?.gpuUploaded) {
        return releaseIndexCpuNow();
      }
      if (sharedIndex) {
        sharedIndex.onUpload(function () {
          sharedIndex.userData.gpuUploaded = true;
          if (!indexReleased) {
            this.array = null;
            indexReleased = true;
          }
        });
      }
      return 0;
    },
    getStats,
  };
}
