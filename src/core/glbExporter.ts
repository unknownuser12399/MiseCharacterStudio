import type { BuiltCharacter, BuiltMeshPart, RigBone } from './types';

function pad4(n: number): number {
  return (n + 3) & ~3;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((Math.min(1, Math.max(0, c)) + 0.055) / 1.055, 2.4);
}

/**
 * Encodes an RGB byte array (width x height x 3) into a valid PNG Uint8Array
 * using CompressionStream('deflate') (works in all modern browsers and Node 18+).
 */
async function encodeRgbPng(rgb: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const stride = 1 + width * 3;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * stride + 1);
  }

  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());

  const png = new Uint8Array(57 + compressed.length);
  const view = new DataView(png.buffer);
  png.set([137, 80, 78, 71, 13, 10, 26, 10], 0);

  let pos = 8;
  const writeChunk = (type: string, data: Uint8Array) => {
    view.setUint32(pos, data.length, false);
    for (let i = 0; i < 4; i++) png[pos + 4 + i] = type.charCodeAt(i);
    png.set(data, pos + 8);

    let crc = -1;
    for (let i = pos + 4; i < pos + 8 + data.length; i++) {
      crc ^= png[i];
      for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    view.setUint32(pos + 8 + data.length, ~crc >>> 0, false);
    pos += 12 + data.length;
  };

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  writeChunk('IHDR', ihdr);
  writeChunk('IDAT', compressed);
  writeChunk('IEND', new Uint8Array(0));
  return png;
}

/**
 * Merges multiple BuiltMeshParts sharing the same material slot into a single draw call
 * so the exported character strictly meets Mise's 2-material budget (Character + Iris).
 */
function mergePartsForSlot(parts: BuiltMeshPart[], name: string): BuiltMeshPart | null {
  if (parts.length === 0) return null;
  let totalVerts = 0;
  let totalIndices = 0;
  let hasUv = false;
  let irisTextureRgb: Uint8Array | undefined;

  for (const p of parts) {
    totalVerts += p.positions.length / 3;
    totalIndices += p.indices.length;
    if (p.uvs) hasUv = true;
    if (p.irisTextureRgb && !irisTextureRgb) irisTextureRgb = p.irisTextureRgb;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : undefined;
  const joints = new Uint16Array(totalVerts * 4);
  const weights = new Float32Array(totalVerts * 4);
  const indices = new Uint32Array(totalIndices);

  let vOff = 0;
  let iOff = 0;
  for (const p of parts) {
    const vc = p.positions.length / 3;
    positions.set(p.positions, vOff * 3);
    normals.set(p.normals, vOff * 3);
    colors.set(p.colors, vOff * 3);
    if (uvs && p.uvs) uvs.set(p.uvs, vOff * 2);
    joints.set(p.joints, vOff * 4);
    weights.set(p.weights, vOff * 4);
    for (let k = 0; k < p.indices.length; k++) {
      indices[iOff + k] = p.indices[k] + vOff;
    }
    vOff += vc;
    iOff += p.indices.length;
  }

  return {
    name,
    category: parts[0].category,
    materialSlot: parts[0].materialSlot,
    positions,
    normals,
    colors,
    uvs,
    indices,
    joints,
    weights,
    irisTextureRgb,
  };
}

/**
 * Exports a BuiltCharacter to a Unity / Mixamo-ready glTF 2.0 binary (.glb) buffer:
 * - Strictly 2 consolidated materials (`Mise_Character`, `Mise_Iris`)
 * - 51-bone Mixamo / Unity Humanoid skeleton (`mixamorig:*` joint hierarchy + inverseBindMatrices)
 * - Max 4 normalized bone weights per vertex
 * - Baked 256x256 PNG iris texture embedded in GLB buffer
 */
export async function exportCharacterGlb(character: BuiltCharacter): Promise<Uint8Array> {
  const charParts = character.parts.filter((p) => p.materialSlot === 'character');
  const irisParts = character.parts.filter((p) => p.materialSlot === 'iris');

  const mergedChar = mergePartsForSlot(charParts, 'Mise_CharacterMesh');
  const mergedIris = mergePartsForSlot(irisParts, 'Mise_IrisMesh');

  const binChunks: Uint8Array[] = [];
  let byteOffset = 0;

  const bufferViews: Array<Record<string, unknown>> = [];
  const accessors: Array<Record<string, unknown>> = [];

  const appendBytes = (bytes: Uint8Array, target?: number): number => {
    const viewIndex = bufferViews.length;
    const view: Record<string, unknown> = {
      buffer: 0,
      byteOffset,
      byteLength: bytes.byteLength,
    };
    if (target !== undefined) view.target = target;
    bufferViews.push(view);

    const padded = pad4(bytes.byteLength);
    binChunks.push(bytes);
    if (padded > bytes.byteLength) {
      binChunks.push(new Uint8Array(padded - bytes.byteLength));
    }
    byteOffset += padded;
    return viewIndex;
  };

  const appendAccessor = (
    typed: Float32Array | Uint16Array | Uint32Array,
    type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4',
    target?: number,
    computeMinMax = false,
  ): number => {
    const componentType =
      typed instanceof Float32Array ? 5126 : typed instanceof Uint16Array ? 5123 : 5125;
    const dims =
      type === 'SCALAR' ? 1 : type === 'VEC2' ? 2 : type === 'VEC3' ? 3 : type === 'VEC4' ? 4 : 16;
    const raw = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const bufferView = appendBytes(raw, target);
    const acc: Record<string, unknown> = {
      bufferView,
      componentType,
      count: typed.length / dims,
      type,
    };
    if (computeMinMax) {
      const min = new Array<number>(dims).fill(Infinity);
      const max = new Array<number>(dims).fill(-Infinity);
      for (let i = 0; i < typed.length; i++) {
        const d = i % dims;
        const v = typed[i];
        if (v < min[d]) min[d] = v;
        if (v > max[d]) max[d] = v;
      }
      acc.min = min;
      acc.max = max;
    }
    accessors.push(acc);
    return accessors.length - 1;
  };

  // Materials & optional Iris PNG texture
  const materials: Array<Record<string, unknown>> = [
    {
      name: 'Mise_Character',
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0,
        roughnessFactor: 0.92,
      },
    },
  ];

  const images: Array<Record<string, unknown>> = [];
  const textures: Array<Record<string, unknown>> = [];
  const samplers: Array<Record<string, unknown>> = [];

  if (mergedIris && mergedIris.irisTextureRgb) {
    const pngBytes = await encodeRgbPng(mergedIris.irisTextureRgb, 256, 256);
    const imgView = appendBytes(pngBytes);
    images.push({ bufferView: imgView, mimeType: 'image/png', name: 'Mise_IrisAtlas' });
    samplers.push({ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 });
    textures.push({ sampler: 0, source: 0 });
    materials.push({
      name: 'Mise_Iris',
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0,
        roughnessFactor: 0.65,
      },
    });
  }

  // Build glTF primitives (1 per material slot -> max 2 draw calls!)
  const primitives: Array<Record<string, unknown>> = [];
  const addPrimitive = (part: BuiltMeshPart, materialIndex: number, includeColorAttr: boolean) => {
    const posAcc = appendAccessor(part.positions, 'VEC3', 34962, true);
    const normAcc = appendAccessor(part.normals, 'VEC3', 34962, false);
    const jointsAcc = appendAccessor(part.joints, 'VEC4', 34962, false);
    const weightsAcc = appendAccessor(part.weights, 'VEC4', 34962, false);
    const idxAcc = appendAccessor(part.indices, 'SCALAR', 34963, false);

    const attributes: Record<string, number> = {
      POSITION: posAcc,
      NORMAL: normAcc,
      JOINTS_0: jointsAcc,
      WEIGHTS_0: weightsAcc,
    };

    if (includeColorAttr) {
      // glTF 2.0 COLOR_0 requires linear RGB
      const linColors = new Float32Array(part.colors.length);
      for (let i = 0; i < part.colors.length; i++) linColors[i] = srgbToLinear(part.colors[i]);
      attributes.COLOR_0 = appendAccessor(linColors, 'VEC3', 34962, false);
    }

    if (part.uvs) {
      attributes.TEXCOORD_0 = appendAccessor(part.uvs, 'VEC2', 34962, false);
    }

    primitives.push({
      attributes,
      indices: idxAcc,
      material: materialIndex,
    });
  };

  if (mergedChar) addPrimitive(mergedChar, 0, true);
  if (mergedIris) addPrimitive(mergedIris, materials.length > 1 ? 1 : 0, materials.length <= 1);

  // Build Mixamo / Unity Humanoid skeleton nodes + inverseBindMatrices
  const bones: RigBone[] = character.bones;
  const nodes: Array<Record<string, unknown>> = [
    {
      name: `${character.config.name}_Root`,
      children: [1, 2], // Mesh node + Hips root joint
    },
    {
      name: `${character.config.name}_Mesh`,
      mesh: 0,
      skin: 0,
    },
  ];

  const jointStartIndex = 2;
  const jointNodeIndices: number[] = [];
  const childrenByBone: number[][] = bones.map(() => []);
  bones.forEach((b, idx) => {
    if (b.parent >= 0) childrenByBone[b.parent].push(jointStartIndex + idx);
  });

  // Inverse bind matrices (column-major 4x4 translation -position for identity-rotation bind pose)
  const ibm = new Float32Array(bones.length * 16);
  bones.forEach((b, idx) => {
    jointNodeIndices.push(jointStartIndex + idx);
    const parentPos = b.parent >= 0 ? bones[b.parent].position : [0, 0, 0];
    const localPos = [
      b.position[0] - parentPos[0],
      b.position[1] - parentPos[1],
      b.position[2] - parentPos[2],
    ];
    const node: Record<string, unknown> = {
      name: b.mixamoName,
      translation: localPos,
    };
    if (childrenByBone[idx].length > 0) {
      node.children = childrenByBone[idx];
    }
    nodes.push(node);

    const o = idx * 16;
    ibm[o] = 1;
    ibm[o + 5] = 1;
    ibm[o + 10] = 1;
    ibm[o + 15] = 1;
    ibm[o + 12] = -b.position[0];
    ibm[o + 13] = -b.position[1];
    ibm[o + 14] = -b.position[2];
  });

  const ibmAcc = appendAccessor(ibm, 'MAT4');

  const gltf: Record<string, unknown> = {
    asset: {
      version: '2.0',
      generator: 'Mise Character Studio v0.1',
      copyright:
        'Mise Character Studio (MIT) | Base head/body geometry adapted from Anime Character AI Guide by toyxyz (CC BY 4.0)',
    },
    scene: 0,
    scenes: [{ name: character.config.name, nodes: [0] }],
    nodes,
    meshes: [{ name: `${character.config.name}_Character`, primitives }],
    skins: [
      {
        name: 'Mixamo_UnityHumanoid',
        skeleton: jointStartIndex,
        joints: jointNodeIndices,
        inverseBindMatrices: ibmAcc,
      },
    ],
    materials,
    buffers: [{ byteLength: byteOffset }],
    bufferViews,
    accessors,
  };

  if (images.length > 0) {
    gltf.images = images;
    gltf.textures = textures;
    gltf.samplers = samplers;
  }

  const jsonStr = JSON.stringify(gltf);
  const jsonBytes = new TextEncoder().encode(jsonStr);
  const jsonPaddedLen = pad4(jsonBytes.byteLength);
  const totalLen = 12 + 8 + jsonPaddedLen + 8 + byteOffset;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  // GLB Header
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true); // version 2
  dv.setUint32(8, totalLen, true);

  // JSON Chunk
  dv.setUint32(12, jsonPaddedLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonPaddedLen; i++) out[20 + i] = 0x20; // space pad

  // BIN Chunk
  const binHeaderPos = 20 + jsonPaddedLen;
  dv.setUint32(binHeaderPos, byteOffset, true);
  dv.setUint32(binHeaderPos + 4, 0x004e4942, true); // 'BIN\0'
  let writePos = binHeaderPos + 8;
  for (const chunk of binChunks) {
    out.set(chunk, writePos);
    writePos += chunk.byteLength;
  }

  return out;
}
