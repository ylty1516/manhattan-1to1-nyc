import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

/**
 * Exports exact 1:1 metric (1 unit = 1 meter) Manhattan 3D models to binary .glb
 * Converts custom procedural ShaderMaterials and onBeforeCompile materials (buildings, roads, land)
 * cleanly into standard PBR MeshStandardMaterial so Blender, Godot 4, Unreal Engine 5,
 * and Windows 3D Viewer open them flawlessly.
 */
export async function exportManhattanGLB({
  scope,
  cityRoot,
  buildingChunkMeshes,
  heroGroup,
  bridgesGroup,
  landMesh,
  sidewalksMesh,
  parksMesh,
  roadsMesh,
  mediansMesh,
  plazasMesh,
  focusCenter,
  onStatus,
}) {
  const exporter = new GLTFExporter();
  const exportScene = new THREE.Scene();
  exportScene.name = `Manhattan_1to1_${scope}`;

  const standardBldgMat = new THREE.MeshStandardMaterial({
    name: "NYC_Buildings_PBR",
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.12,
  });

  const standardLandMat = new THREE.MeshStandardMaterial({
    name: "NYC_Sidewalk_Landmass_PBR",
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.03,
  });

  const standardSidewalksMat = new THREE.MeshStandardMaterial({
    name: "NYC_Sidewalks_PBR",
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.03,
  });

  const standardParksMat = new THREE.MeshStandardMaterial({
    name: "NYC_Parks_PBR",
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });

  const standardRoadsMat = new THREE.MeshStandardMaterial({
    name: "NYC_Roads_Asphalt_PBR",
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });

  const standardMediansMat = new THREE.MeshStandardMaterial({
    name: "NYC_Medians_PBR",
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
  });

  const standardPlazasMat = new THREE.MeshStandardMaterial({
    name: "NYC_Pedestrian_Plazas_PBR",
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.03,
  });

  const sanitizedMatCache = new Map();

  /**
   * Ensures any material on exported groups is a clean standard PBR MeshStandardMaterial
   * with no custom onBeforeCompile shader hooks, PMREM envMap refs, or raw ShaderMaterial references.
   */
  function toCleanPBRMaterial(mat) {
    if (!mat) return standardBldgMat;
    if (sanitizedMatCache.has(mat)) return sanitizedMatCache.get(mat);

    const hasCustomShader =
      mat.isShaderMaterial ||
      mat.isRawShaderMaterial ||
      (typeof mat.onBeforeCompile === "function" &&
        mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) ||
      (typeof mat.customProgramCacheKey === "function" &&
        mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey);

    if (!hasCustomShader && mat.isMeshStandardMaterial && !mat.envMap) {
      sanitizedMatCache.set(mat, mat);
      return mat;
    }

    const clean = new THREE.MeshStandardMaterial({
      name: mat.name || "NYC_Export_PBR",
      color: mat.color ? mat.color.clone() : new THREE.Color(0xd0d0d0),
      vertexColors: !!mat.vertexColors,
      roughness: typeof mat.roughness === "number" ? mat.roughness : 0.78,
      metalness: typeof mat.metalness === "number" ? mat.metalness : 0.1,
      map: mat.map || null,
      roughnessMap: mat.roughnessMap || null,
      metalnessMap: mat.metalnessMap || null,
      bumpMap: mat.bumpMap || null,
      bumpScale: typeof mat.bumpScale === "number" ? mat.bumpScale : 1.0,
      normalMap: mat.normalMap || null,
      alphaMap: mat.alphaMap || null,
      alphaTest: typeof mat.alphaTest === "number" ? mat.alphaTest : 0,
      emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: mat.emissiveMap || null,
      emissiveIntensity: typeof mat.emissiveIntensity === "number" ? mat.emissiveIntensity : 0.0,
      transparent: !!mat.transparent,
      opacity: typeof mat.opacity === "number" ? mat.opacity : 1.0,
      side: mat.side ?? THREE.FrontSide,
    });
    clean.envMap = null;
    clean.userData = {};
    sanitizedMatCache.set(mat, clean);
    return clean;
  }

  const SAFE_GLTF_ATTRS = new Set(["position", "normal", "uv", "uv1", "color", "tangent"]);

  function sanitizeGeometryForGLTF(srcGeo) {
    if (!srcGeo || !srcGeo.attributes) return srcGeo;
    let needsClean = false;
    let needsNormFix = false;
    for (const [key, attr] of Object.entries(srcGeo.attributes)) {
      if (!SAFE_GLTF_ATTRS.has(key) || attr?.isInstancedBufferAttribute) {
        needsClean = true;
        break;
      }
      if ((key === "normal" || key === "color") && !(attr.array instanceof Float32Array)) {
        needsClean = true;
        break;
      }
    }
    const srcNrm = srcGeo.getAttribute("normal");
    if (srcNrm && !srcNrm.isInstancedBufferAttribute) {
      for (let i = 0; i < srcNrm.count; i++) {
        const nx = srcNrm.getX(i);
        const ny = srcNrm.getY(i);
        const nz = srcNrm.getZ(i);
        const lenSq = nx * nx + ny * ny + nz * nz;
        if (!Number.isFinite(lenSq) || Math.abs(lenSq - 1.0) > 0.002) {
          needsNormFix = true;
          needsClean = true;
          break;
        }
      }
    }
    if (!needsClean) return srcGeo;

    const geo = new THREE.BufferGeometry();
    for (const key of SAFE_GLTF_ATTRS) {
      const attr = srcGeo.getAttribute(key);
      if (!attr || attr.isInstancedBufferAttribute) continue;
      if (key === "normal" && (needsNormFix || !(attr.array instanceof Float32Array))) {
        const arr = new Float32Array(attr.count * 3);
        for (let i = 0; i < attr.count; i++) {
          const nx = attr.getX(i);
          const ny = attr.getY(i);
          const nz = attr.getZ(i);
          const len = Math.hypot(nx, ny, nz);
          if (Number.isFinite(len) && len > 1e-6) {
            arr[i * 3] = nx / len;
            arr[i * 3 + 1] = ny / len;
            arr[i * 3 + 2] = nz / len;
          } else {
            arr[i * 3] = 0;
            arr[i * 3 + 1] = 1;
            arr[i * 3 + 2] = 0;
          }
        }
        geo.setAttribute("normal", new THREE.BufferAttribute(arr, 3));
      } else if (key === "color" && !(attr.array instanceof Float32Array)) {
        const itemSize = attr.itemSize || 3;
        const arr = new Float32Array(attr.count * itemSize);
        for (let i = 0; i < attr.count; i++) {
          arr[i * itemSize] = attr.getX(i);
          if (itemSize > 1) arr[i * itemSize + 1] = attr.getY(i);
          if (itemSize > 2) arr[i * itemSize + 2] = attr.getZ(i);
          if (itemSize > 3) arr[i * itemSize + 3] = attr.getW(i);
        }
        geo.setAttribute(key, new THREE.BufferAttribute(arr, itemSize));
      } else {
        geo.setAttribute(key, attr.clone());
      }
    }
    if (srcGeo.index) geo.setIndex(srcGeo.index.clone());
    return geo;
  }

  function cloneCleanGroup(srcGroup) {
    const cloned = srcGroup.clone(true);
    cloned.visible = true;
    const toRemove = [];
    cloned.traverse((obj) => {
      obj.visible = true;
      if (obj.isLight || obj.isSprite) {
        toRemove.push(obj);
        return;
      }
      if (!obj.isMesh) return;
      if (obj.geometry) {
        obj.geometry = sanitizeGeometryForGLTF(obj.geometry);
      }
      if (obj.customDepthMaterial) obj.customDepthMaterial = undefined;
      if (obj.customDistanceMaterial) obj.customDistanceMaterial = undefined;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => toCleanPBRMaterial(m));
      } else {
        obj.material = toCleanPBRMaterial(obj.material);
      }
    });
    for (const obj of toRemove) {
      if (obj.parent) obj.parent.remove(obj);
    }
    return cloned;
  }

  function cloneCleanMesh(mesh, overrideMat = null) {
    const srcGeo = mesh.geometry;
    const geo = new THREE.BufferGeometry();
    const pos = srcGeo.getAttribute("position");
    if (pos) geo.setAttribute("position", pos.clone());

    const nrm = srcGeo.getAttribute("normal");
    if (nrm) {
      if (nrm.array instanceof Float32Array) {
        geo.setAttribute("normal", nrm.clone());
      } else {
        // Convert compact Int8 normalized normals to glTF-compliant Float32Array
        const fNrm = new Float32Array(nrm.count * 3);
        for (let i = 0; i < nrm.count; i++) {
          fNrm[i * 3] = nrm.getX(i);
          fNrm[i * 3 + 1] = nrm.getY(i);
          fNrm[i * 3 + 2] = nrm.getZ(i);
        }
        geo.setAttribute("normal", new THREE.BufferAttribute(fNrm, 3));
      }
    }

    const col = srcGeo.getAttribute("color");
    if (col) {
      const fCol = new Float32Array(col.count * 3);
      for (let i = 0; i < col.count; i++) {
        fCol[i * 3] = col.getX(i);
        fCol[i * 3 + 1] = col.getY(i);
        fCol[i * 3 + 2] = col.getZ(i);
      }
      geo.setAttribute("color", new THREE.BufferAttribute(fCol, 3));
    }

    const uv = srcGeo.getAttribute("uv");
    if (uv && uv.array instanceof Float32Array) {
      geo.setAttribute("uv", uv.clone());
    }

    if (srcGeo.index) {
      geo.setIndex(srcGeo.index.clone());
    }

    const mat = overrideMat || toCleanPBRMaterial(mesh.material);
    const m = new THREE.Mesh(geo, mat);
    m.name = mesh.name || "NYC_Mesh";
    m.position.copy(mesh.position);
    m.rotation.copy(mesh.rotation);
    m.scale.copy(mesh.scale);
    return m;
  }

  // Extract only triangles inside a spatial radius for fast local neighborhood GLB export!
  function sliceChunkByRadius(chunkMesh, cx, cz, radius) {
    const srcPos = chunkMesh.geometry.getAttribute("position");
    const srcNrm = chunkMesh.geometry.getAttribute("normal");
    const srcCol = chunkMesh.geometry.getAttribute("color");
    if (!srcPos) return null;

    const r2 = radius * radius;
    const outPos = [];
    const outNrm = [];
    const outCol = [];

    for (let i = 0; i < srcPos.count; i += 3) {
      const mx = (srcPos.getX(i) + srcPos.getX(i + 1) + srcPos.getX(i + 2)) / 3;
      const mz = (srcPos.getZ(i) + srcPos.getZ(i + 1) + srcPos.getZ(i + 2)) / 3;
      const dx = mx - cx;
      const dz = mz - cz;
      if (dx * dx + dz * dz <= r2) {
        for (let k = 0; k < 3; k++) {
          const vi = i + k;
          outPos.push(srcPos.getX(vi), srcPos.getY(vi), srcPos.getZ(vi));
          if (srcNrm) outNrm.push(srcNrm.getX(vi), srcNrm.getY(vi), srcNrm.getZ(vi));
          if (srcCol) outCol.push(srcCol.getX(vi), srcCol.getY(vi), srcCol.getZ(vi));
        }
      }
    }
    if (outPos.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(outPos, 3));
    if (outNrm.length) geo.setAttribute("normal", new THREE.Float32BufferAttribute(outNrm, 3));
    if (outCol.length) geo.setAttribute("color", new THREE.Float32BufferAttribute(outCol, 3));
    return new THREE.Mesh(geo, standardBldgMat);
  }

  onStatus("正在构建标准 PBR 1:1 导出场景...");
  await new Promise((r) => setTimeout(r, 40));

  if (scope === "landmarks") {
    exportScene.add(cloneCleanGroup(heroGroup));
    exportScene.add(cloneCleanGroup(bridgesGroup));
  } else if (scope === "local") {
    const cx = focusCenter.x;
    const cz = focusCenter.z;
    const rad = 1200;
    const group = new THREE.Group();
    group.name = "LocalNeighborhood_1200m";
    for (const cm of buildingChunkMeshes) {
      const sliced = sliceChunkByRadius(cm, cx, cz, rad);
      if (sliced) group.add(sliced);
    }
    // Include any hero landmarks within radius using exact boundsCenter/boundsRadius
    for (const child of heroGroup.children) {
      if (child.name === "Hero_Landmark_Street_Details") continue;
      const bc = child.userData?.boundsCenter;
      const hx = bc ? bc.x : child.position.x;
      const hz = bc ? bc.z : child.position.z;
      const hr = typeof child.userData?.boundsRadius === "number" ? child.userData.boundsRadius : 180;
      if (Math.hypot(hx - cx, hz - cz) <= rad + Math.min(hr, 1100)) {
        group.add(cloneCleanGroup(child));
      }
    }
    for (const child of bridgesGroup.children) {
      if (Math.hypot(child.position.x - cx, child.position.z - cz) <= rad + 800) {
        group.add(cloneCleanGroup(child));
      }
    }
    // Shift local origin near (0,0,0) for convenient editing in Blender/Godot/UE5 while keeping 1:1 meters!
    group.position.set(-cx, 0, -cz);
    exportScene.add(group);
  } else if (scope === "midtown") {
    // Lower + Midtown + Central Park South (chunks covering z from -3500 to +5500)
    for (const cm of buildingChunkMeshes) {
      const bb = cm.geometry.boundingBox;
      if (bb && bb.max.z >= -3500) {
        exportScene.add(cloneCleanMesh(cm, standardBldgMat));
      }
    }
    exportScene.add(cloneCleanGroup(heroGroup));
    exportScene.add(cloneCleanGroup(bridgesGroup));
  } else if (scope === "full") {
    // Convert custom onBeforeCompile roadMat, landMat, sidewalksMat, medianMat & plazaMat cleanly into standard PBR materials!
    const resolvedSidewalksMesh =
      sidewalksMesh || (cityRoot ? cityRoot.getObjectByName("Manhattan_Sidewalks") : null);
    if (landMesh) exportScene.add(cloneCleanMesh(landMesh, standardLandMat));
    if (resolvedSidewalksMesh) {
      exportScene.add(cloneCleanMesh(resolvedSidewalksMesh, standardSidewalksMat));
    }
    if (parksMesh) exportScene.add(cloneCleanMesh(parksMesh, standardParksMat));
    if (roadsMesh) exportScene.add(cloneCleanMesh(roadsMesh, standardRoadsMat));
    if (mediansMesh) exportScene.add(cloneCleanMesh(mediansMesh, standardMediansMat));
    if (plazasMesh) exportScene.add(cloneCleanMesh(plazasMesh, standardPlazasMat));
    for (const cm of buildingChunkMeshes) {
      exportScene.add(cloneCleanMesh(cm, standardBldgMat));
    }
    exportScene.add(cloneCleanGroup(heroGroup));
    exportScene.add(cloneCleanGroup(bridgesGroup));
  }

  onStatus("正在编码二进制 .glb 文件，请稍候...");
  await new Promise((r) => setTimeout(r, 40));

  const glbBuffer = await new Promise((resolve, reject) => {
    exporter.parse(
      exportScene,
      (res) => resolve(res),
      (err) => reject(err),
      { binary: true, onlyVisible: true }
    );
  });

  const blob = new Blob([glbBuffer], { type: "model/gltf-binary" });
  const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `manhattan_1to1_${scope}.glb`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  onStatus(`✅ 导出完成：manhattan_1to1_${scope}.glb（${sizeMb} MB，1:1 真实米制单位）`);
  return { filename: `manhattan_1to1_${scope}.glb`, sizeMb };
}
