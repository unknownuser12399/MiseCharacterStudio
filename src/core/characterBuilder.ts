import {
  buildFaceLabCharacter,
  clampBodyParams,
  clampFaceParams,
  computeVertexNormals,
  getDefaultBodyParams,
  getDefaultFaceParams,
  getFaceLabEngine,
  hexToRgb01,
  tintVertexColor,
} from './faceLabAdapter';
import { generateHairMesh } from './hairGenerator';
import {
  createRigidSkinBuffers,
  getPoseDefinition,
  remapToMixamoRig,
  remapVertexWeights,
} from './mixamoRig';
import {
  extractAnatomyLandmarks,
  generateOutfitMeshes,
  isBasewearVertex,
} from './outfitGenerator';
import { getStyleById } from './presets';
import type {
  BodyParams,
  BudgetLimitCheck,
  BudgetReport,
  BuiltCharacter,
  BuiltMeshPart,
  CharacterConfig,
  FaceParams,
  LodLevel,
  RGB,
  RigBone,
  StyleConfig,
  Vec3,
} from './types';

export const CHARACTER_LIMITS = {
  maxTotalTriangles: 150_000,
  maxMaterials: 2,
  maxBones: 60,
  maxWeightsPerVertex: 4,
  maxTextures: 1,
} as const;

export function resolveFaceParams(style: StyleConfig, char: CharacterConfig): FaceParams {
  const base = getDefaultFaceParams();
  const merged = { ...base };
  for (const [k, v] of Object.entries(style.faceDefaults) as Array<[keyof FaceParams, number]>) {
    if (typeof v === 'number' && Number.isFinite(v)) merged[k] = v;
  }
  for (const [k, delta] of Object.entries(char.faceDeltas) as Array<[keyof FaceParams, number]>) {
    if (typeof delta === 'number' && Number.isFinite(delta)) merged[k] = merged[k] + delta;
  }
  return clampFaceParams(merged);
}

export function resolveBodyParams(style: StyleConfig, char: CharacterConfig): BodyParams {
  const base = getDefaultBodyParams();
  const merged = { ...base };
  for (const [k, v] of Object.entries(style.bodyDefaults) as Array<[keyof BodyParams, number]>) {
    if (typeof v === 'number' && Number.isFinite(v)) merged[k] = v;
  }
  for (const [k, delta] of Object.entries(char.bodyDeltas) as Array<[keyof BodyParams, number]>) {
    if (typeof delta === 'number' && Number.isFinite(delta)) merged[k] = merged[k] + delta;
  }
  return clampBodyParams(merged);
}

/**
 * Evaluates a quaternion-based rigid transform (from Face Lab rig.evaluate) on a 3D point.
 */
function rotateQuat(q: [number, number, number, number], v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * v[2] - qz * v[1]);
  const ty = 2 * (qz * v[0] - qx * v[2]);
  const tz = 2 * (qx * v[1] - qy * v[0]);
  return [
    v[0] + qw * tx + (qy * tz - qz * ty),
    v[1] + qw * ty + (qz * tx - qx * tz),
    v[2] + qw * tz + (qx * ty - qy * tx),
  ];
}

/**
 * Applies linear blend skinning from Face Lab's evaluated joint transforms to any vertex buffer
 * that carries canonical 51-bone skin weights.
 */
function applyPoseToMesh(
  positions: Float32Array,
  joints: Uint16Array,
  weights: Float32Array,
  restBones: RigBone[],
  posedBoneWorld: Array<{ pos: Vec3; rot: [number, number, number, number] }>,
): Float32Array {
  const out = new Float32Array(positions.length);
  const vCount = positions.length / 3;
  for (let i = 0; i < vCount; i++) {
    const px = positions[i * 3];
    const py = positions[i * 3 + 1];
    const pz = positions[i * 3 + 2];
    let ox = 0;
    let oy = 0;
    let oz = 0;
    for (let k = 0; k < 4; k++) {
      const w = weights[i * 4 + k];
      if (w <= 1e-6) continue;
      const bi = joints[i * 4 + k];
      const restP = restBones[bi].position;
      const target = posedBoneWorld[bi];
      const rel: Vec3 = [px - restP[0], py - restP[1], pz - restP[2]];
      const rotRel = rotateQuat(target.rot, rel);
      ox += (target.pos[0] + rotRel[0]) * w;
      oy += (target.pos[1] + rotRel[1]) * w;
      oz += (target.pos[2] + rotRel[2]) * w;
    }
    out[i * 3] = ox;
    out[i * 3 + 1] = oy;
    out[i * 3 + 2] = oz;
  }
  return out;
}

/**
 * Bakes the tinted anime iris vertex colors into a 256x256 RGB texture matching Face Lab UV orientation.
 */
function bakeIrisTextureRgb(
  uvs: Float32Array,
  colors: Float32Array,
  indices: Uint32Array,
  size = 256,
): Uint8Array {
  const rgb = new Uint8Array(size * size * 3);
  const lastVert = Math.max(0, colors.length / 3 - 1);
  const outerR = Math.round(colors[lastVert * 3] * 255);
  const outerG = Math.round(colors[lastVert * 3 + 1] * 255);
  const outerB = Math.round(colors[lastVert * 3 + 2] * 255);

  for (let i = 0; i < size * size; i++) {
    rgb[i * 3] = outerR;
    rgb[i * 3 + 1] = outerG;
    rgb[i * 3 + 2] = outerB;
  }

  for (let t = 0; t < indices.length; t += 3) {
    const i0 = indices[t];
    const i1 = indices[t + 1];
    const i2 = indices[t + 2];

    const x0 = uvs[i0 * 2] * size - 0.5;
    const y0 = (1 - uvs[i0 * 2 + 1]) * size - 0.5;
    const x1 = uvs[i1 * 2] * size - 0.5;
    const y1 = (1 - uvs[i1 * 2 + 1]) * size - 0.5;
    const x2 = uvs[i2 * 2] * size - 0.5;
    const y2 = (1 - uvs[i2 * 2 + 1]) * size - 0.5;

    const u = x1 - x0;
    const v = y1 - y0;
    const w = x2 - x0;
    const z = y2 - y0;
    const det = u * z - v * w;
    if (Math.abs(det) < 1e-8) continue;

    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1, y2)));

    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const l = ((px - x0) * z - (py - y0) * w) / det;
        const h = ((py - y0) * u - (px - x0) * v) / det;
        if (l < -1e-5 || h < -1e-5 || l + h > 1.00001) continue;
        const w0 = 1 - l - h;
        const outOff = (py * size + px) * 3;
        rgb[outOff] = Math.max(
          0,
          Math.min(
            255,
            Math.round((colors[i0 * 3] * w0 + colors[i1 * 3] * l + colors[i2 * 3] * h) * 255),
          ),
        );
        rgb[outOff + 1] = Math.max(
          0,
          Math.min(
            255,
            Math.round(
              (colors[i0 * 3 + 1] * w0 + colors[i1 * 3 + 1] * l + colors[i2 * 3 + 1] * h) * 255,
            ),
          ),
        );
        rgb[outOff + 2] = Math.max(
          0,
          Math.min(
            255,
            Math.round(
              (colors[i0 * 3 + 2] * w0 + colors[i1 * 3 + 2] * l + colors[i2 * 3 + 2] * h) * 255,
            ),
          ),
        );
      }
    }
  }
  return rgb;
}

/**
 * Spatial vertex-clustering mesh decimation for LOD2 (keeps bone weights intact).
 */
function decimatePart(part: BuiltMeshPart, cellMeters: number): BuiltMeshPart {
  const vCount = part.positions.length / 3;
  const cellToNew = new Map<string, number>();
  const oldToNew = new Uint32Array(vCount);
  const newPos: number[] = [];
  const newCol: number[] = [];
  const newUv: number[] = [];
  const newJts: number[] = [];
  const newWts: number[] = [];
  const cellCounts: number[] = [];

  for (let i = 0; i < vCount; i++) {
    const x = part.positions[i * 3];
    const y = part.positions[i * 3 + 1];
    const z = part.positions[i * 3 + 2];
    const key = `${Math.round(x / cellMeters)},${Math.round(y / cellMeters)},${Math.round(z / cellMeters)}`;
    let ni = cellToNew.get(key);
    if (ni === undefined) {
      ni = newPos.length / 3;
      cellToNew.set(key, ni);
      newPos.push(x, y, z);
      newCol.push(part.colors[i * 3], part.colors[i * 3 + 1], part.colors[i * 3 + 2]);
      if (part.uvs) newUv.push(part.uvs[i * 2], part.uvs[i * 2 + 1]);
      newJts.push(part.joints[i * 4], part.joints[i * 4 + 1], part.joints[i * 4 + 2], part.joints[i * 4 + 3]);
      newWts.push(part.weights[i * 4], part.weights[i * 4 + 1], part.weights[i * 4 + 2], part.weights[i * 4 + 3]);
      cellCounts.push(1);
    } else {
      const c = cellCounts[ni];
      const inv = 1 / (c + 1);
      newPos[ni * 3] = (newPos[ni * 3] * c + x) * inv;
      newPos[ni * 3 + 1] = (newPos[ni * 3 + 1] * c + y) * inv;
      newPos[ni * 3 + 2] = (newPos[ni * 3 + 2] * c + z) * inv;
      newCol[ni * 3] = (newCol[ni * 3] * c + part.colors[i * 3]) * inv;
      newCol[ni * 3 + 1] = (newCol[ni * 3 + 1] * c + part.colors[i * 3 + 1]) * inv;
      newCol[ni * 3 + 2] = (newCol[ni * 3 + 2] * c + part.colors[i * 3 + 2]) * inv;
      cellCounts[ni] = c + 1;
    }
    oldToNew[i] = ni;
  }

  const outIdx: number[] = [];
  for (let i = 0; i < part.indices.length; i += 3) {
    const a = oldToNew[part.indices[i]];
    const b = oldToNew[part.indices[i + 1]];
    const c = oldToNew[part.indices[i + 2]];
    if (a !== b && b !== c && a !== c) {
      outIdx.push(a, b, c);
    }
  }

  if (outIdx.length === 0) return part;

  const posArr = new Float32Array(newPos);
  const idxArr = new Uint32Array(outIdx);
  return {
    ...part,
    positions: posArr,
    normals: computeVertexNormals(posArr, idxArr),
    colors: new Float32Array(newCol),
    uvs: part.uvs ? new Float32Array(newUv) : undefined,
    indices: idxArr,
    joints: new Uint16Array(newJts),
    weights: new Float32Array(newWts),
  };
}

export interface BuildCharacterOptions {
  lodLevel?: LodLevel;
  applyPose?: boolean; // true for viewport display; false keeps bind/T-pose for clean export
  styleOverride?: StyleConfig;
}

const FACE_LAB_CACHE = new Map<string, ReturnType<typeof buildFaceLabCharacter>>();
const MAX_CACHE_ENTRIES = 12;

function getCachedFaceLab(
  face: FaceParams,
  body: BodyParams,
  stage: 'low' | 'final',
): ReturnType<typeof buildFaceLabCharacter> {
  const key = `${stage}|${JSON.stringify(face)}|${JSON.stringify(body)}`;
  const hit = FACE_LAB_CACHE.get(key);
  if (hit) {
    FACE_LAB_CACHE.delete(key);
    FACE_LAB_CACHE.set(key, hit);
    return hit;
  }
  const built = buildFaceLabCharacter(face, body, stage);
  FACE_LAB_CACHE.set(key, built);
  if (FACE_LAB_CACHE.size > MAX_CACHE_ENTRIES) {
    const oldest = FACE_LAB_CACHE.keys().next().value;
    if (oldest !== undefined) FACE_LAB_CACHE.delete(oldest);
  }
  return built;
}

/**
 * End-to-end pure character assembly library (zero DOM/Three.js dependencies).
 */
export function buildCharacter(
  config: CharacterConfig,
  options: BuildCharacterOptions = {},
): BuiltCharacter {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const lodLevel: LodLevel = options.lodLevel ?? 0;
  const style = options.styleOverride ?? getStyleById(config.styleId);
  const resolvedFace = resolveFaceParams(style, config);
  const resolvedBody = resolveBodyParams(style, config);

  const stage: 'low' | 'final' = lodLevel === 0 ? 'final' : 'low';
  const fl = getCachedFaceLab(resolvedFace, resolvedBody, stage);
  const { rig } = getFaceLabEngine();

  // 1. Remap 125-joint Face Lab rig -> 51-bone Mixamo / Unity Humanoid rig
  const remapped = remapToMixamoRig(fl.rawSkin);
  const skinWeightResult = remapVertexWeights(fl.rawSkin.weights, remapped.sourceToTarget);
  let maxWeightsObserved = skinWeightResult.maxWeightsObserved;

  // 2. Convert Face Lab's Connected_skin mesh to world meters + tinted colors + basewear
  const skinObj = fl.appearance.objs[0];
  const skinVertCount = skinObj.v.length;
  const bodyPositions = new Float32Array(skinVertCount * 3);
  const bodyColors = new Float32Array(skinVertCount * 3);

  // Identify lip vertices (mouth region) so lip color slider tints only lips
  const lipVerts = new Uint8Array(skinVertCount);
  for (let fi = 0; fi < fl.connected.f.length; fi++) {
    if (fl.connected.regions[fi] === 'mouth') {
      for (const vi of fl.connected.f[fi]) lipVerts[vi] = 1;
    }
  }

  const lm = extractAnatomyLandmarks(remapped.bones);
  const basewearRgb = hexToRgb01(config.outfit.basewearColor);

  for (let i = 0; i < skinVertCount; i++) {
    const wp = fl.connected.positions[i] as Vec3;
    bodyPositions[i * 3] = wp[0];
    bodyPositions[i * 3 + 1] = wp[1];
    bodyPositions[i * 3 + 2] = wp[2];

    const rawC = skinObj.c[i] as RGB;
    let tinted = tintVertexColor(rawC, 'skin', config.palette, lipVerts[i] === 1);

    // Built-in modest athletic basewear painted onto torso/pelvis so bare areas are always covered
    const bw = isBasewearVertex(wp, lm);
    if (bw !== null) {
      const shade = 0.88 + 0.12 * rawC[0];
      tinted = [
        Math.min(1, basewearRgb[0] * shade),
        Math.min(1, basewearRgb[1] * shade),
        Math.min(1, basewearRgb[2] * shade),
      ];
    }

    bodyColors[i * 3] = tinted[0];
    bodyColors[i * 3 + 1] = tinted[1];
    bodyColors[i * 3 + 2] = tinted[2];
  }

  // Triangulate quads/polygons & track per-triangle semantic region
  const rawBodyIndices: number[] = [];
  const triRegions: string[] = [];
  for (let fi = 0; fi < skinObj.f.length; fi++) {
    const face = skinObj.f[fi] as number[];
    const reg = fl.connected.regions[fi] ?? 'body';
    for (let k = 2; k < face.length; k++) {
      rawBodyIndices.push(face[0], face[k - 1], face[k]);
      triRegions.push(reg);
    }
  }
  const fullBodyIndices = new Uint32Array(rawBodyIndices);
  const fullBodyNormals = computeVertexNormals(bodyPositions, fullBodyIndices);

  // 3. Build conforming outfits + compute hidden skin culling mask
  const outfitResult = generateOutfitMeshes({
    outfit: config.outfit,
    bodyPositions,
    bodyNormals: fullBodyNormals,
    bodyIndices: fullBodyIndices,
    bodyJoints: skinWeightResult.joints,
    bodyWeights: skinWeightResult.weights,
    bodyRegions: triRegions,
    bones: remapped.bones,
  });

  // Optionally cull covered body triangles (respecting docs/designs/first-build.md)
  let finalBodyIndices = fullBodyIndices;
  if (config.outfit.cullHiddenSkin && outfitResult.coveredBodyTriangles.size > 0) {
    const kept: number[] = [];
    const triCount = fullBodyIndices.length / 3;
    for (let ti = 0; ti < triCount; ti++) {
      if (outfitResult.coveredBodyTriangles.has(ti)) continue;
      kept.push(fullBodyIndices[ti * 3], fullBodyIndices[ti * 3 + 1], fullBodyIndices[ti * 3 + 2]);
    }
    finalBodyIndices = new Uint32Array(kept);
  }

  // Split skin mesh conceptually for triangle budget reporting (head vs body)
  const parts: BuiltMeshPart[] = [];
  let headSkinTriCount = 0;
  let bodySkinTriCount = 0;
  for (let ti = 0; ti < finalBodyIndices.length / 3; ti++) {
    // Check original region via vertex Y relative to neck
    const v0 = finalBodyIndices[ti * 3];
    if (bodyPositions[v0 * 3 + 1] >= fl.headBounds.neckY) headSkinTriCount++;
    else bodySkinTriCount++;
  }

  parts.push({
    name: 'Character_Skin',
    category: 'body',
    materialSlot: 'character',
    positions: bodyPositions,
    normals: computeVertexNormals(bodyPositions, finalBodyIndices),
    colors: bodyColors,
    indices: finalBodyIndices,
    joints: skinWeightResult.joints,
    weights: skinWeightResult.weights,
  });

  // 4. Add eye, iris, pupil, catchlight, lash, and brow meshes (rigidly skinned to Head bone)
  let sharedIrisRgb: Uint8Array | undefined;
  for (let oi = 1; oi < fl.appearance.objs.length; oi++) {
    const o = fl.appearance.objs[oi];
    const vCount = o.v.length;
    const pos = new Float32Array(vCount * 3);
    const col = new Float32Array(vCount * 3);
    const uvs = o.uv ? new Float32Array(vCount * 2) : undefined;

    for (let i = 0; i < vCount; i++) {
      const wp = fl.connected.world(o.v[i]) as Vec3;
      pos[i * 3] = wp[0];
      pos[i * 3 + 1] = wp[1];
      pos[i * 3 + 2] = wp[2];

      const tinted = tintVertexColor(o.c[i] as RGB, o.group, config.palette);
      col[i * 3] = tinted[0];
      col[i * 3 + 1] = tinted[1];
      col[i * 3 + 2] = tinted[2];

      if (uvs && o.uv) {
        uvs[i * 2] = o.uv[i][0];
        uvs[i * 2 + 1] = o.uv[i][1];
      }
    }

    const triList: number[] = [];
    for (const face of o.f as number[][]) {
      for (let k = 2; k < face.length; k++) {
        triList.push(face[0], face[k - 1], face[k]);
      }
    }
    const idx = new Uint32Array(triList);
    const { joints, weights } = createRigidSkinBuffers(vCount, remapped.headBoneIndex);

    let irisTextureRgb: Uint8Array | undefined;
    if (o.group === 'iris' && uvs) {
      if (!sharedIrisRgb) {
        sharedIrisRgb = bakeIrisTextureRgb(uvs, col, idx, 256);
      }
      irisTextureRgb = sharedIrisRgb;
    }

    parts.push({
      name: o.name,
      category: 'eyes',
      materialSlot: o.group === 'iris' ? 'iris' : 'character',
      positions: pos,
      normals: computeVertexNormals(pos, idx),
      colors: col,
      uvs,
      indices: idx,
      joints,
      weights,
      irisTextureRgb,
    });
  }

  // 5. Add procedural anime hair anchored to fitted head bounds
  const hairPart = generateHairMesh(
    config.hair,
    fl.headBounds,
    remapped.headBoneIndex,
    style.hairChunkiness,
  );
  if (hairPart) parts.push(hairPart);

  // 6. Add conforming outfit parts
  for (const op of outfitResult.parts) parts.push(op);

  // 7. Apply optional LOD2 spatial decimation (preserve eyes/face landmarks, decimate body/hair/outfits)
  const finalParts =
    lodLevel === 2
      ? parts.map((p) => {
          if (p.category === 'eyes') return p;
          if (p.category === 'hair') return decimatePart(p, 0.014);
          return decimatePart(p, 0.022);
        })
      : parts;

  // 8. Apply live pose deformation if requested (for viewport preview or posed export)
  let bonesOut: RigBone[] = remapped.bones.map((b) => ({
    ...b,
    position: [...b.position] as Vec3,
    rotation: [...b.rotation] as [number, number, number, number],
  }));

  if (options.applyPose !== false) {
    const poseDef = getPoseDefinition(config.pose);
    const evaluated = rig.evaluate(fl.rawSkin, poseDef);
    const rawNameToIdx = new Map<string, number>();
    fl.rawSkin.joints.forEach((j: any, i: number) => rawNameToIdx.set(j.name, i));

    const posedWorld = remapped.bones.map((b) => {
      const rIdx = rawNameToIdx.get(b.name);
      if (rIdx !== undefined && evaluated.transforms?.[rIdx]) {
        const tf = evaluated.transforms[rIdx];
        return {
          pos: [tf.position[0], tf.position[1], tf.position[2]] as Vec3,
          rot: [tf.rotation[0], tf.rotation[1], tf.rotation[2], tf.rotation[3]] as [
            number,
            number,
            number,
            number,
          ],
        };
      }
      return { pos: b.position, rot: [0, 0, 0, 1] as [number, number, number, number] };
    });

    for (const part of finalParts) {
      part.positions = applyPoseToMesh(
        part.positions,
        part.joints,
        part.weights,
        remapped.bones,
        posedWorld,
      );
      part.normals = computeVertexNormals(part.positions, part.indices);
    }

    bonesOut = remapped.bones.map((b, i) => ({
      ...b,
      position: posedWorld[i].pos,
      rotation: posedWorld[i].rot,
    }));
  }

  // 9. Compute hard-limit BudgetReport
  let eyeTriangles = 0;
  let hairTriangles = 0;
  let outfitTriangles = 0;
  let totalVertices = 0;
  const materialSlots = new Set<string>();

  for (const p of finalParts) {
    const tris = p.indices.length / 3;
    totalVertices += p.positions.length / 3;
    materialSlots.add(p.materialSlot);
    if (p.category === 'eyes') eyeTriangles += tris;
    else if (p.category === 'hair') hairTriangles += tris;
    else if (p.category === 'outfit') outfitTriangles += tris;
  }

  // Re-evaluate skin triangle count after optional LOD2 decimation
  const skinPart = finalParts[0];
  const actualSkinTris = skinPart.indices.length / 3;
  const headRatio =
    headSkinTriCount + bodySkinTriCount > 0
      ? headSkinTriCount / (headSkinTriCount + bodySkinTriCount)
      : 0.25;
  const headTriangles = Math.round(actualSkinTris * headRatio) + eyeTriangles;
  const bodyAndOutfitTriangles = Math.round(actualSkinTris * (1 - headRatio)) + outfitTriangles;
  const totalTriangles = finalParts.reduce((acc, p) => acc + p.indices.length / 3, 0);

  // Estimate GLB byte size (pos+norm+col+joints+weights ~= 60 bytes/vert, 6-12 bytes/tri + ~15KB iris PNG)
  const estimatedGlbKb = Math.round((totalVertices * 60 + totalTriangles * 12 + 16_000) / 1024);

  const checks: BudgetLimitCheck[] = [
    {
      label: 'Total Triangles',
      current: totalTriangles,
      limit: CHARACTER_LIMITS.maxTotalTriangles,
      unit: 'tris',
      ok: totalTriangles <= CHARACTER_LIMITS.maxTotalTriangles,
      source: totalTriangles > CHARACTER_LIMITS.maxTotalTriangles ? 'Combined character mesh' : undefined,
    },
    {
      label: 'Materials',
      current: materialSlots.size,
      limit: CHARACTER_LIMITS.maxMaterials,
      unit: 'mats',
      ok: materialSlots.size <= CHARACTER_LIMITS.maxMaterials,
    },
    {
      label: 'Skeleton Bones',
      current: bonesOut.length,
      limit: CHARACTER_LIMITS.maxBones,
      unit: 'bones',
      ok: bonesOut.length <= CHARACTER_LIMITS.maxBones,
    },
    {
      label: 'Max Weights / Vertex',
      current: maxWeightsObserved,
      limit: CHARACTER_LIMITS.maxWeightsPerVertex,
      unit: 'bones',
      ok: maxWeightsObserved <= CHARACTER_LIMITS.maxWeightsPerVertex,
    },
  ];

  const budget: BudgetReport = {
    totalTriangles,
    headTriangles,
    hairTriangles,
    bodyAndOutfitTriangles,
    materialCount: materialSlots.size,
    boneCount: bonesOut.length,
    maxWeightsPerVertex: maxWeightsObserved,
    estimatedGlbKb,
    allWithinLimits: checks.every((c) => c.ok),
    checks,
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    config,
    style,
    resolvedFace,
    resolvedBody,
    parts: finalParts,
    bones: bonesOut,
    budget,
    lodLevel,
    buildTimeMs: Math.round(t1 - t0),
  };
}
