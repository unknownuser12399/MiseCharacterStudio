import { computeVertexNormals, hexToRgb01 } from './faceLabAdapter';
import type { BuiltMeshPart, OutfitConfig, RGB, RigBone, Vec3 } from './types';

interface AnatomyLandmarks {
  hipsY: number;
  spineY: number;
  chestY: number;
  neckY: number;
  shoulderY: number;
  shoulderX: number;
  elbowX: number;
  elbowY: number;
  wristX: number;
  wristY: number;
  upperLegY: number;
  kneeY: number;
  ankleY: number;
  toeY: number;
  hipCenterZ: number;
  boneByName: Map<string, number>;
}

function getBonePos(bones: RigBone[], name: string, fallback: Vec3): Vec3 {
  return bones.find((b) => b.name === name)?.position ?? fallback;
}

export function extractAnatomyLandmarks(bones: RigBone[]): AnatomyLandmarks {
  const boneByName = new Map<string, number>();
  bones.forEach((b, i) => boneByName.set(b.name, i));

  const hips = getBonePos(bones, 'Hips', [0, 0.93, 0]);
  const spine = getBonePos(bones, 'Spine', [0, 1.11, 0]);
  const chest = getBonePos(bones, 'Chest', [0, 1.34, 0]);
  const neck = getBonePos(bones, 'Neck', [0, 1.46, 0]);
  const lArm = getBonePos(bones, 'LeftUpperArm', [0.13, 1.42, 0]);
  const lElbow = getBonePos(bones, 'LeftLowerArm', [0.32, 1.25, 0]);
  const lHand = getBonePos(bones, 'LeftHand', [0.48, 1.11, 0]);
  const lHip = getBonePos(bones, 'LeftUpperLeg', [0.1, 0.9, 0]);
  const lKnee = getBonePos(bones, 'LeftLowerLeg', [0.11, 0.5, 0]);
  const lFoot = getBonePos(bones, 'LeftFoot', [0.11, 0.07, 0]);
  const lToe = getBonePos(bones, 'LeftBigToeBase', [0.09, 0.02, 0.12]);

  return {
    hipsY: hips[1],
    spineY: spine[1],
    chestY: chest[1],
    neckY: neck[1],
    shoulderY: lArm[1],
    shoulderX: Math.abs(lArm[0]),
    elbowX: Math.abs(lElbow[0]),
    elbowY: lElbow[1],
    wristX: Math.abs(lHand[0]),
    wristY: lHand[1],
    upperLegY: lHip[1],
    kneeY: lKnee[1],
    ankleY: lFoot[1],
    toeY: lToe[1],
    hipCenterZ: hips[2],
    boneByName,
  };
}

function scaleRgb(c: RGB, k: number): RGB {
  return [
    Math.max(0, Math.min(1, c[0] * k)),
    Math.max(0, Math.min(1, c[1] * k)),
    Math.max(0, Math.min(1, c[2] * k)),
  ];
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/**
 * Checks whether a body vertex falls in the built-in modest basewear area
 * (athletic bandeau/tank + fitted briefs) so bare skin is always modestly covered.
 */
export function isBasewearVertex(pos: Vec3, lm: AnatomyLandmarks): 'top' | 'bottom' | null {
  const x = Math.abs(pos[0]);
  const y = pos[1];
  const torsoHalfX = lm.shoulderX * 1.05;

  // Briefs / athletic shorts basewear around pelvis/crotch
  const briefsTop = lm.hipsY + (lm.spineY - lm.hipsY) * 0.25;
  const briefsBot = lm.upperLegY - (lm.upperLegY - lm.kneeY) * 0.16;
  if (y <= briefsTop && y >= briefsBot && x < lm.shoulderX * 1.25) {
    return 'bottom';
  }

  // Bandeau / athletic sports top across chest
  const bustTop = lm.chestY + (lm.neckY - lm.chestY) * 0.18;
  const bustBot = lm.spineY + (lm.chestY - lm.spineY) * 0.22;
  if (y <= bustTop && y >= bustBot && x < torsoHalfX) {
    return 'top';
  }

  return null;
}

/**
 * Extracts a conforming garment shell directly from the body skin mesh, offsetting along
 * vertex normals and inheriting exact 4-bone skin weights so clothing deforms smoothly.
 */
function buildConformingShell(params: {
  name: string;
  bodyPositions: Float32Array;
  bodyNormals: Float32Array;
  bodyIndices: Uint32Array;
  bodyJoints: Uint16Array;
  bodyWeights: Float32Array;
  bodyRegions: string[]; // per triangle
  predicate: (pos: Vec3, vertIndex: number) => boolean;
  offsetFn: (pos: Vec3) => number;
  colorFn: (pos: Vec3, normal: Vec3) => RGB;
  coveredBodyTriangles?: Set<number>;
  cullSafePredicate?: (pos: Vec3) => boolean;
}): BuiltMeshPart | null {
  const {
    name,
    bodyPositions,
    bodyNormals,
    bodyIndices,
    bodyJoints,
    bodyWeights,
    bodyRegions,
    predicate,
    offsetFn,
    colorFn,
    coveredBodyTriangles,
    cullSafePredicate,
  } = params;

  const vertCount = bodyPositions.length / 3;
  const vertSelected = new Uint8Array(vertCount);
  const vertPosCache: Vec3[] = new Array(vertCount);

  for (let i = 0; i < vertCount; i++) {
    const p: Vec3 = [bodyPositions[i * 3], bodyPositions[i * 3 + 1], bodyPositions[i * 3 + 2]];
    vertPosCache[i] = p;
    if (predicate(p, i)) vertSelected[i] = 1;
  }

  const selectedTris: number[] = [];
  const triCount = bodyIndices.length / 3;

  // Use majority-vertex selection (2+ vertices inside) so garment borders are continuous
  for (let ti = 0; ti < triCount; ti++) {
    if (bodyRegions[ti] !== 'body' && bodyRegions[ti] !== 'neck') continue;
    const i0 = bodyIndices[ti * 3];
    const i1 = bodyIndices[ti * 3 + 1];
    const i2 = bodyIndices[ti * 3 + 2];
    const hits = vertSelected[i0] + vertSelected[i1] + vertSelected[i2];
    if (hits >= 2) {
      selectedTris.push(ti);
      if (coveredBodyTriangles && cullSafePredicate && hits === 3) {
        if (
          cullSafePredicate(vertPosCache[i0]) &&
          cullSafePredicate(vertPosCache[i1]) &&
          cullSafePredicate(vertPosCache[i2])
        ) {
          coveredBodyTriangles.add(ti);
        }
      }
    }
  }

  if (selectedTris.length === 0) return null;

  const remap = new Map<number, number>();
  const outPos: number[] = [];
  const outCol: number[] = [];
  const outJoints: number[] = [];
  const outWeights: number[] = [];
  const outIdx: number[] = [];
  const edgeCount = new Map<string, number>();

  const getOrAdd = (origIdx: number): number => {
    const existing = remap.get(origIdx);
    if (existing !== undefined) return existing;
    const p = vertPosCache[origIdx];
    const n: Vec3 = [
      bodyNormals[origIdx * 3],
      bodyNormals[origIdx * 3 + 1],
      bodyNormals[origIdx * 3 + 2],
    ];
    const off = offsetFn(p);
    const displaced: Vec3 = [p[0] + n[0] * off, Math.max(0.001, p[1] + n[1] * off), p[2] + n[2] * off];
    const col = colorFn(displaced, n);

    const newIdx = outPos.length / 3;
    remap.set(origIdx, newIdx);
    outPos.push(displaced[0], displaced[1], displaced[2]);
    outCol.push(col[0], col[1], col[2]);

    const jBase = origIdx * 4;
    outJoints.push(
      bodyJoints[jBase],
      bodyJoints[jBase + 1],
      bodyJoints[jBase + 2],
      bodyJoints[jBase + 3],
    );
    outWeights.push(
      bodyWeights[jBase],
      bodyWeights[jBase + 1],
      bodyWeights[jBase + 2],
      bodyWeights[jBase + 3],
    );
    return newIdx;
  };

  for (const ti of selectedTris) {
    const a = getOrAdd(bodyIndices[ti * 3]);
    const b = getOrAdd(bodyIndices[ti * 3 + 1]);
    const c = getOrAdd(bodyIndices[ti * 3 + 2]);
    outIdx.push(a, b, c);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
    }
  }

  // Smooth open boundary loop vertices (Taubin-style 2-pass border relaxation) for crisp tailored hems
  const borderNeighbors = new Map<number, number[]>();
  for (const [key, cnt] of edgeCount.entries()) {
    if (cnt !== 1) continue;
    const [uStr, vStr] = key.split(':');
    const u = Number(uStr);
    const v = Number(vStr);
    if (!borderNeighbors.has(u)) borderNeighbors.set(u, []);
    if (!borderNeighbors.has(v)) borderNeighbors.set(v, []);
    borderNeighbors.get(u)!.push(v);
    borderNeighbors.get(v)!.push(u);
  }
  const positions = new Float32Array(outPos);
  for (let pass = 0; pass < 3; pass++) {
    const snapshot = new Float32Array(positions);
    for (const [vi, nbrs] of borderNeighbors.entries()) {
      if (nbrs.length !== 2) continue;
      const a = nbrs[0];
      const b = nbrs[1];
      positions[vi * 3] = snapshot[vi * 3] * 0.45 + (snapshot[a * 3] + snapshot[b * 3]) * 0.275;
      positions[vi * 3 + 1] =
        snapshot[vi * 3 + 1] * 0.35 + (snapshot[a * 3 + 1] + snapshot[b * 3 + 1]) * 0.325;
      positions[vi * 3 + 2] =
        snapshot[vi * 3 + 2] * 0.45 + (snapshot[a * 3 + 2] + snapshot[b * 3 + 2]) * 0.275;
    }
  }

  const colors = new Float32Array(outCol);
  const indices = new Uint32Array(outIdx);
  const normals = computeVertexNormals(positions, indices);

  return {
    name,
    category: 'outfit',
    materialSlot: 'character',
    positions,
    normals,
    colors,
    indices,
    joints: new Uint16Array(outJoints),
    weights: new Float32Array(outWeights),
  };
}

/**
 * Procedurally constructs a flared pleated anime skirt fitted to the character's actual waist & pelvis.
 */
function buildPleatedSkirt(
  bodyPositions: Float32Array,
  lm: AnatomyLandmarks,
  primaryHex: string,
  accentHex: string,
): BuiltMeshPart {
  const baseCol = hexToRgb01(primaryHex);
  const accentCol = hexToRgb01(accentHex);

  const waistY = lm.hipsY + (lm.spineY - lm.hipsY) * 0.42;
  const hipY = lm.upperLegY;
  const hemY = lm.upperLegY - (lm.upperLegY - lm.kneeY) * 0.52;

  // Measure actual character radius at waist & pelvis so skirt never clips
  let waistRx = 0.1;
  let waistRzF = 0.08;
  let waistRzB = 0.09;
  let hipRx = 0.14;
  let hipRzF = 0.1;
  let hipRzB = 0.13;

  for (let i = 0; i < bodyPositions.length; i += 3) {
    const x = Math.abs(bodyPositions[i]);
    const y = bodyPositions[i + 1];
    const z = bodyPositions[i + 2] - lm.hipCenterZ;
    if (x > lm.shoulderX * 1.45) continue; // ignore arms/hands
    if (Math.abs(y - waistY) < 0.04) {
      if (x > waistRx) waistRx = x;
      if (z > waistRzF) waistRzF = z;
      if (-z > waistRzB) waistRzB = -z;
    }
    if (Math.abs(y - hipY) < 0.05) {
      if (x > hipRx) hipRx = x;
      if (z > hipRzF) hipRzF = z;
      if (-z > hipRzB) hipRzB = -z;
    }
  }

  waistRx += 0.011;
  waistRzF += 0.012;
  waistRzB += 0.013;
  hipRx += 0.022;
  hipRzF += 0.024;
  hipRzB += 0.026;

  const pleats = 16;
  const cols = pleats * 3; // 3 segments per knife pleat
  const rows = 9;
  const positions: number[] = [];
  const colors: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const indices: number[] = [];

  const hipsBone = lm.boneByName.get('Hips') ?? 0;
  const spineBone = lm.boneByName.get('Spine') ?? 1;
  const lLegBone = lm.boneByName.get('LeftUpperLeg') ?? hipsBone;
  const rLegBone = lm.boneByName.get('RightUpperLeg') ?? hipsBone;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = waistband top, 1 = hem bottom
    const y = waistY + (hemY - waistY) * v;
    const isBand = v < 0.14;
    const flare = Math.pow(v, 1.05);

    const rxBase = waistRx + (hipRx * 1.24 - waistRx) * flare;
    const rzFBase = waistRzF + (hipRzF * 1.32 - waistRzF) * flare;
    const rzBBase = waistRzB + (hipRzB * 1.32 - waistRzB) * flare;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Knife pleat wave deepens toward hem
      const pleatPhase = (c % 3) / 3;
      const pleatDepth = isBand ? 0 : (0.005 + 0.015 * v) * (pleatPhase === 0 ? 1 : pleatPhase === 1 ? -0.6 : 0.25);

      const rx = rxBase + pleatDepth;
      const rz = (cosT >= 0 ? rzFBase : rzBBase) + pleatDepth;

      const x = sinT * rx;
      const z = lm.hipCenterZ + cosT * rz;
      positions.push(x, y, z);

      // Pleat shading + crisp accent stripe near bottom hem
      const isHemStripe = v > 0.84 && v < 0.92;
      const pleatShade = pleatPhase === 1 ? 0.82 : pleatPhase === 0 ? 1.02 : 0.94;
      const col = isHemStripe
        ? scaleRgb(accentCol, pleatShade)
        : isBand
          ? scaleRgb(baseCol, 0.86)
          : scaleRgb(baseCol, pleatShade);
      colors.push(col[0], col[1], col[2]);

      // Smooth skinning: waistband follows Spine+Hips, lower hem blends Hips + Left/Right UpLeg
      if (v < 0.25) {
        joints.push(hipsBone, spineBone, 0, 0);
        weights.push(0.75, 0.25, 0, 0);
      } else {
        const legShare = Math.min(0.45, (v - 0.25) * 0.6) * Math.min(1, Math.abs(sinT) * 1.3);
        const legBone = sinT >= 0 ? lLegBone : rLegBone;
        joints.push(hipsBone, legBone, 0, 0);
        weights.push(1 - legShare, legShare, 0, 0);
      }
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      // Outer face
      indices.push(a, d, b);
      indices.push(b, d, e);
      // Inner underside face (so looking slightly upward never shows transparent skirt)
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  const posArr = new Float32Array(positions);
  const idxArr = new Uint32Array(indices);
  return {
    name: 'Outfit_PleatedSkirt',
    category: 'outfit',
    materialSlot: 'character',
    positions: posArr,
    normals: computeVertexNormals(posArr, idxArr),
    colors: new Float32Array(colors),
    indices: idxArr,
    joints: new Uint16Array(joints),
    weights: new Float32Array(weights),
  };
}

/**
 * Adds a sculpted anime sailor collar + front chest bow onto the sailor blouse.
 */
function buildSailorRibbon(lm: AnatomyLandmarks, accentHex: string): BuiltMeshPart {
  const accent = hexToRgb01(accentHex);
  const darkAccent = scaleRgb(accent, 0.78);
  const chestBone = lm.boneByName.get('Chest') ?? 2;

  const cy = lm.chestY + (lm.neckY - lm.chestY) * 0.25;
  const cz = lm.hipCenterZ + 0.115;
  const s = lm.shoulderX * 0.42;

  // Compact stylized anime ribbon knot + 2 angled tails
  const verts: [Vec3, RGB][] = [
    // Center knot
    [[0, cy + s * 0.2, cz + s * 0.25], accent],
    [[-s * 0.22, cy, cz + s * 0.22], darkAccent],
    [[s * 0.22, cy, cz + s * 0.22], darkAccent],
    [[0, cy - s * 0.2, cz + s * 0.25], accent],
    // Left bow wing
    [[-s * 0.95, cy + s * 0.35, cz + s * 0.1], accent],
    [[-s * 0.85, cy - s * 0.25, cz + s * 0.1], darkAccent],
    // Right bow wing
    [[s * 0.95, cy + s * 0.35, cz + s * 0.1], accent],
    [[s * 0.85, cy - s * 0.25, cz + s * 0.1], darkAccent],
    // Left ribbon tail
    [[-s * 0.12, cy - s * 0.15, cz + s * 0.18], accent],
    [[-s * 0.58, cy - s * 1.35, cz + s * 0.14], accent],
    [[-s * 0.18, cy - s * 1.42, cz + s * 0.16], darkAccent],
    // Right ribbon tail
    [[s * 0.12, cy - s * 0.15, cz + s * 0.18], accent],
    [[s * 0.18, cy - s * 1.42, cz + s * 0.16], darkAccent],
    [[s * 0.58, cy - s * 1.35, cz + s * 0.14], accent],
  ];

  const pos = new Float32Array(verts.length * 3);
  const col = new Float32Array(verts.length * 3);
  const jts = new Uint16Array(verts.length * 4);
  const wts = new Float32Array(verts.length * 4);

  verts.forEach(([p, c], i) => {
    pos[i * 3] = p[0];
    pos[i * 3 + 1] = p[1];
    pos[i * 3 + 2] = p[2];
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
    jts[i * 4] = chestBone;
    wts[i * 4] = 1;
  });

  const idx = new Uint32Array([
    0, 1, 2, 1, 3, 2,
    0, 4, 1, 1, 4, 5, 1, 5, 3,
    0, 2, 6, 2, 7, 6, 2, 3, 7,
    8, 9, 10, 8, 10, 3,
    11, 3, 12, 11, 12, 13,
  ]);

  return {
    name: 'Outfit_SailorRibbon',
    category: 'outfit',
    materialSlot: 'character',
    positions: pos,
    normals: computeVertexNormals(pos, idx),
    colors: col,
    indices: idx,
    joints: jts,
    weights: wts,
  };
}

/**
 * Adds a small chest ID badge seated cleanly on the character's left chest surface.
 */
function buildChestIdBadge(bodyPositions: Float32Array, lm: AnatomyLandmarks): BuiltMeshPart {
  const chestBone = lm.boneByName.get('Chest') ?? 2;
  const bx = lm.shoulderX * 0.44;
  const by = lm.chestY - (lm.chestY - lm.spineY) * 0.08;

  // Measure actual front chest surface Z near (bx, by) so badge sits flush on blazer
  let surfaceZ = lm.hipCenterZ + 0.1;
  for (let i = 0; i < bodyPositions.length; i += 3) {
    const px = bodyPositions[i];
    const py = bodyPositions[i + 1];
    const pz = bodyPositions[i + 2];
    if (Math.abs(px - bx) < 0.045 && Math.abs(py - by) < 0.045 && pz > surfaceZ) {
      surfaceZ = pz;
    }
  }
  const bz = surfaceZ + 0.015;
  const w = 0.025;
  const h = 0.016;
  const d = 0.004;

  const white: RGB = [0.95, 0.95, 0.97];
  const rim: RGB = [0.22, 0.23, 0.27];
  const photo: RGB = [0.78, 0.65, 0.45];

  const verts: [Vec3, RGB][] = [
    [[bx - w, by + h, bz + d], white],
    [[bx + w, by + h, bz + d], white],
    [[bx + w, by - h, bz + d], white],
    [[bx - w, by - h, bz + d], white],
    [[bx - w, by + h, bz], rim],
    [[bx + w, by + h, bz], rim],
    [[bx + w, by - h, bz], rim],
    [[bx - w, by - h, bz], rim],
    [[bx - w * 0.72, by + h * 0.55, bz + d + 0.001], photo],
    [[bx - w * 0.1, by + h * 0.55, bz + d + 0.001], photo],
    [[bx - w * 0.1, by - h * 0.55, bz + d + 0.001], photo],
    [[bx - w * 0.72, by - h * 0.55, bz + d + 0.001], photo],
  ];

  const pos = new Float32Array(verts.length * 3);
  const col = new Float32Array(verts.length * 3);
  const jts = new Uint16Array(verts.length * 4);
  const wts = new Float32Array(verts.length * 4);

  verts.forEach(([p, c], i) => {
    pos[i * 3] = p[0];
    pos[i * 3 + 1] = p[1];
    pos[i * 3 + 2] = p[2];
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
    jts[i * 4] = chestBone;
    wts[i * 4] = 1;
  });

  const idx = new Uint32Array([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4,
    2, 3, 7, 2, 7, 6,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
    8, 10, 9, 8, 11, 10,
  ]);

  return {
    name: 'Outfit_IdBadge',
    category: 'outfit',
    materialSlot: 'character',
    positions: pos,
    normals: computeVertexNormals(pos, idx),
    colors: col,
    indices: idx,
    joints: jts,
    weights: wts,
  };
}

export interface OutfitBuildOutput {
  parts: BuiltMeshPart[];
  coveredBodyTriangles: Set<number>;
}

/**
 * Generates all selected modular outfit meshes conforming to the character's fitted body,
 * and returns the set of body triangles safe to cull underneath opaque garments.
 */
export function generateOutfitMeshes(params: {
  outfit: OutfitConfig;
  bodyPositions: Float32Array;
  bodyNormals: Float32Array;
  bodyIndices: Uint32Array;
  bodyJoints: Uint16Array;
  bodyWeights: Float32Array;
  bodyRegions: string[];
  bones: RigBone[];
}): OutfitBuildOutput {
  const { outfit, bodyPositions, bodyNormals, bodyIndices, bodyJoints, bodyWeights, bodyRegions, bones } =
    params;

  const lm = extractAnatomyLandmarks(bones);
  const parts: BuiltMeshPart[] = [];
  const coveredBodyTriangles = new Set<number>();

  const topCol = hexToRgb01(outfit.topColor);
  const topAccent = hexToRgb01(outfit.topAccentColor);
  const bottomCol = hexToRgb01(outfit.bottomColor);
  const shoeCol = hexToRgb01(outfit.footwearColor);

  const armReach = (x: number, frac: number) =>
    x <= lm.shoulderX + (lm.wristX - lm.shoulderX) * frac;

  // --- TOPS ---
  if (outfit.top !== 'basewear') {
    // Cover shoulders cleanly right up to the collar base (with subtle front V-dip for blazer/sailor)
    const collarBaseY = lm.neckY + 0.008;
    const hemY =
      outfit.top === 'tunic' || outfit.top === 'blazer'
        ? lm.upperLegY - (lm.upperLegY - lm.kneeY) * 0.08
        : lm.hipsY + (lm.spineY - lm.hipsY) * 0.28;

    const sleeveFrac =
      outfit.top === 'hoodie' || outfit.top === 'blazer'
        ? 0.94
        : outfit.top === 'tshirt' || outfit.top === 'sailor'
          ? 0.36
          : 0.04; // sleeveless tunic

    const shell = buildConformingShell({
      name: `Outfit_Top_${outfit.top}`,
      bodyPositions,
      bodyNormals,
      bodyIndices,
      bodyJoints,
      bodyWeights,
      bodyRegions,
      coveredBodyTriangles,
      predicate: (p) => {
        const ax = Math.abs(p[0]);
        // Keep a clean collar opening at center-front throat while covering the full top of shoulders
        const frontV =
          p[2] > lm.hipCenterZ && ax < lm.shoulderX * 0.52
            ? (1 - ax / (lm.shoulderX * 0.52)) * 0.038
            : 0;
        const maxY = collarBaseY - frontV;
        if (p[1] > maxY || p[1] < hemY) return false;
        if (!armReach(ax, sleeveFrac)) return false;
        if (
          ax > lm.shoulderX * 1.15 &&
          p[1] < lm.chestY - 0.18 &&
          outfit.top !== 'hoodie' &&
          outfit.top !== 'blazer'
        ) {
          return false;
        }
        return true;
      },
      cullSafePredicate: (p) => {
        const ax = Math.abs(p[0]);
        return (
          p[1] < collarBaseY - 0.055 &&
          p[1] > hemY + 0.035 &&
          armReach(ax, Math.max(0, sleeveFrac - 0.14))
        );
      },
      offsetFn: (p) => {
        const baseOff =
          outfit.top === 'hoodie'
            ? 0.014
            : outfit.top === 'blazer'
              ? 0.0115
              : outfit.top === 'tunic'
                ? 0.011
                : 0.0085;
        const waistProximity = Math.exp(-Math.pow((p[1] - lm.spineY) / 0.12, 2));
        return baseOff + waistProximity * (outfit.top === 'hoodie' ? 0.008 : 0.0035);
      },
      colorFn: (p) => {
        const ax = Math.abs(p[0]);
        if (outfit.top === 'blazer') {
          const isFront = p[2] > lm.hipCenterZ + 0.012;
          const beltY = lm.hipsY + (lm.spineY - lm.hipsY) * 0.34;
          const tFromNeck = Math.max(0, Math.min(1, (collarBaseY - p[1]) / (collarBaseY - beltY)));
          const shirtHalfW = lm.shoulderX * (0.44 - tFromNeck * 0.16);
          const lapelHalfW = shirtHalfW + 0.022;
          if (isFront && p[1] >= beltY - 0.015 && ax < shirtHalfW) {
            return ax < 0.005 ? scaleRgb(topAccent, 0.88) : topAccent;
          }
          if (isFront && p[1] >= beltY - 0.015 && ax < lapelHalfW) {
            return scaleRgb(topCol, 0.8);
          }
          if (isFront && Math.abs(p[1] - beltY) < 0.018 && ax < lm.shoulderX * 0.52) {
            return ax < 0.016 ? [0.7, 0.7, 0.74] : [0.15, 0.14, 0.16];
          }
          if (ax > lm.shoulderX + (lm.wristX - lm.shoulderX) * 0.88) {
            return scaleRgb(topCol, 0.88);
          }
          return topCol;
        }
        if (outfit.top === 'sailor') {
          if (p[1] > lm.chestY + (lm.neckY - lm.chestY) * 0.2 && (p[2] < lm.hipCenterZ + 0.04 || ax > lm.shoulderX * 0.32)) {
            return topAccent;
          }
          if (ax > lm.shoulderX + (lm.wristX - lm.shoulderX) * 0.29) {
            return topAccent;
          }
          return topCol;
        }
        if (outfit.top === 'hoodie') {
          if (p[1] < hemY + 0.035 || ax > lm.shoulderX + (lm.wristX - lm.shoulderX) * 0.84) {
            return topAccent;
          }
          if (ax < 0.012 && p[2] > lm.hipCenterZ) {
            return scaleRgb(topAccent, 0.9);
          }
          return topCol;
        }
        if (outfit.top === 'tunic') {
          if (Math.abs(p[1] - (lm.hipsY + (lm.spineY - lm.hipsY) * 0.45)) < 0.026) {
            return topAccent;
          }
          if (p[1] < hemY + 0.028) return scaleRgb(topAccent, 0.92);
          return topCol;
        }
        if (p[1] > collarBaseY - 0.028) return mixRgb(topCol, topAccent, 0.7);
        return topCol;
      },
    });

    if (shell) parts.push(shell);
    if (outfit.top === 'sailor') {
      parts.push(buildSailorRibbon(lm, outfit.topAccentColor));
    }
    if (outfit.top === 'blazer') {
      parts.push(buildChestIdBadge(bodyPositions, lm));
    }
  }

  // --- BOTTOMS ---
  if (outfit.bottom === 'skirt') {
    parts.push(buildPleatedSkirt(bodyPositions, lm, outfit.bottomColor, outfit.topAccentColor));
  } else if (outfit.bottom === 'shorts' || outfit.bottom === 'pants') {
    const topY = lm.hipsY + (lm.spineY - lm.hipsY) * 0.38;
    const botY =
      outfit.bottom === 'shorts'
        ? lm.upperLegY - (lm.upperLegY - lm.kneeY) * 0.44
        : lm.ankleY + 0.02;

    const shell = buildConformingShell({
      name: `Outfit_Bottom_${outfit.bottom}`,
      bodyPositions,
      bodyNormals,
      bodyIndices,
      bodyJoints,
      bodyWeights,
      bodyRegions,
      coveredBodyTriangles,
      predicate: (p) => {
        const ax = Math.abs(p[0]);
        return p[1] <= topY && p[1] >= botY && ax < lm.shoulderX * 1.4;
      },
      cullSafePredicate: (p) => {
        const ax = Math.abs(p[0]);
        return p[1] < topY - 0.03 && p[1] > botY + 0.035 && ax < lm.shoulderX * 1.3;
      },
      offsetFn: () => (outfit.bottom === 'pants' ? 0.0085 : 0.0095),
      colorFn: (p) => {
        // Subtle waistband & cuff detail
        if (p[1] > topY - 0.025) return scaleRgb(bottomCol, 0.82);
        if (p[1] < botY + 0.022) return scaleRgb(bottomCol, 0.9);
        return bottomCol;
      },
    });
    if (shell) parts.push(shell);
  }

  // --- FOOTWEAR ---
  if (outfit.footwear !== 'barefoot') {
    const bootTopY =
      outfit.footwear === 'boots'
        ? lm.kneeY - (lm.kneeY - lm.ankleY) * 0.16
        : outfit.footwear === 'loafers'
          ? lm.ankleY + (lm.kneeY - lm.ankleY) * 0.55 // includes anime knee-socks!
          : lm.ankleY + 0.045;

    const shoeCutoffY =
      outfit.footwear === 'boots' ? bootTopY : lm.ankleY + 0.035;

    const shell = buildConformingShell({
      name: `Outfit_Footwear_${outfit.footwear}`,
      bodyPositions,
      bodyNormals,
      bodyIndices,
      bodyJoints,
      bodyWeights,
      bodyRegions,
      coveredBodyTriangles,
      predicate: (p) => p[1] <= bootTopY && Math.abs(p[0]) < lm.shoulderX * 1.5,
      cullSafePredicate: (p) => p[1] <= shoeCutoffY - 0.02,
      offsetFn: (p) => {
        if (outfit.footwear === 'loafers' && p[1] > shoeCutoffY) return 0.003; // snug sock
        return p[1] < lm.toeY + 0.015 ? 0.009 : 0.0075;
      },
      colorFn: (p) => {
        if (outfit.footwear === 'loafers' && p[1] > shoeCutoffY) {
          // Crisp off-white / dark school sock
          return p[1] > bootTopY - 0.018 ? scaleRgb(topAccent, 0.9) : [0.95, 0.95, 0.97];
        }
        // Crisp ground-rim sole contrast along bottom of shoe
        if (p[1] < 0.01) {
          return outfit.footwear === 'sneakers' ? [0.92, 0.92, 0.94] : [0.16, 0.15, 0.17];
        }
        if (outfit.footwear === 'boots' && p[1] > bootTopY - 0.028) {
          return scaleRgb(shoeCol, 0.78);
        }
        return shoeCol;
      },
    });
    if (shell) parts.push(shell);
  }

  return { parts, coveredBodyTriangles };
}
