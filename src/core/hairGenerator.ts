import { computeVertexNormals, hexToRgb01 } from './faceLabAdapter';
import type { FaceLabBuildResult } from './faceLabAdapter';
import { createRigidSkinBuffers } from './mixamoRig';
import type { BuiltMeshPart, HairConfig, RGB, Vec3 } from './types';

interface MeshAccumulator {
  positions: number[];
  colors: number[];
  indices: number[];
}

function createAcc(): MeshAccumulator {
  return { positions: [], colors: [], indices: [] };
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function scaleRgb(a: RGB, s: number): RGB {
  return [
    Math.max(0, Math.min(1, a[0] * s)),
    Math.max(0, Math.min(1, a[1] * s)),
    Math.max(0, Math.min(1, a[2] * s)),
  ];
}

function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-8 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function mul3(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function evalBezier(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
    uuu * p0[2] + 3 * uu * t * p1[2] + 3 * u * tt * p2[2] + ttt * p3[2],
  ];
}

interface StrandOptions {
  points: Vec3[];
  width: number;
  thickness: number;
  outwardHint: Vec3;
  primary: RGB;
  highlight: RGB;
  rootShade?: number;
  tipTaperStart?: number;
  segments?: number;
}

/**
 * Adds a sculpted anime hair clump (curved arched ribbon tapering cleanly to a crisp anime tip)
 * with darkened roots, soft angel-ring sheen, and tip highlight blend.
 */
function addHairStrand(acc: MeshAccumulator, opts: StrandOptions): void {
  const {
    points,
    width,
    thickness,
    outwardHint,
    primary,
    highlight,
    rootShade = 0.78,
    tipTaperStart = 0.52,
  } = opts;
  const segs = opts.segments ?? 10;
  if (points.length < 2) return;

  const spine: Vec3[] = [];
  if (points.length === 4) {
    for (let i = 0; i <= segs; i++) {
      spine.push(evalBezier(points[0], points[1], points[2], points[3], i / segs));
    }
  } else {
    for (let i = 0; i <= segs; i++) {
      const u = (i / segs) * (points.length - 1);
      const idx = Math.min(points.length - 2, Math.floor(u));
      const f = u - idx;
      const a = points[idx];
      const b = points[idx + 1];
      spine.push([
        a[0] + (b[0] - a[0]) * f,
        a[1] + (b[1] - a[1]) * f,
        a[2] + (b[2] - a[2]) * f,
      ]);
    }
  }

  const baseVertex = acc.positions.length / 3;
  const rings = spine.length - 1;

  for (let i = 0; i < rings; i++) {
    const t = i / rings;
    const p = spine[i];
    const next = spine[i + 1];
    const prev = i > 0 ? spine[i - 1] : p;
    const tangent = normalize3(sub3(next, prev));

    let side = cross3(outwardHint, tangent);
    if (Math.hypot(side[0], side[1], side[2]) < 1e-4) {
      side = cross3([1, 0, 0], tangent);
    }
    side = normalize3(side);
    const out = normalize3(cross3(tangent, side));

    let wScale = 1.0;
    if (t < 0.12) {
      wScale = 0.84 + (t / 0.12) * 0.16;
    } else if (t > tipTaperStart) {
      const u = (t - tipTaperStart) / (1 - tipTaperStart);
      wScale = Math.max(0.05, Math.pow(1 - u, 1.3));
    }
    const halfW = width * 0.5 * wScale;
    const thick = thickness * wScale;

    // Smooth arched 6-point cross-section (crest, upper-right, right, inner, left, upper-left)
    const vCrest = add3(p, mul3(out, thick * 0.68));
    const vUR = add3(add3(p, mul3(out, thick * 0.44)), mul3(side, halfW * 0.62));
    const vRight = add3(p, mul3(side, halfW));
    const vInner = add3(p, mul3(out, -thick * 0.32));
    const vLeft = add3(p, mul3(side, -halfW));
    const vUL = add3(add3(p, mul3(out, thick * 0.44)), mul3(side, -halfW * 0.62));

    const rootK = Math.min(1, t / 0.25);
    const shade = rootShade + (1 - rootShade) * rootK;
    const angelRing = Math.exp(-Math.pow((t - 0.32) / 0.12, 2)) * 0.19;
    const tipMix = Math.max(0, (t - 0.58) / 0.42) * 0.38;
    const baseCol = mixRgb(scaleRgb(primary, shade), highlight, tipMix);
    const crestCol = mixRgb(baseCol, [1, 1, 1], angelRing);
    const midCol = mixRgb(baseCol, [1, 1, 1], angelRing * 0.55);
    const edgeCol = scaleRgb(baseCol, 0.9);
    const innerCol = scaleRgb(baseCol, 0.66);

    const ringVerts: [Vec3, RGB][] = [
      [vCrest, crestCol],
      [vUR, midCol],
      [vRight, edgeCol],
      [vInner, innerCol],
      [vLeft, edgeCol],
      [vUL, midCol],
    ];
    for (const [pos, col] of ringVerts) {
      acc.positions.push(pos[0], pos[1], pos[2]);
      acc.colors.push(col[0], col[1], col[2]);
    }
  }

  const tipPos = spine[spine.length - 1];
  const tipCol = mixRgb(primary, highlight, 0.45);
  const tipIdx = acc.positions.length / 3;
  acc.positions.push(tipPos[0], tipPos[1], tipPos[2]);
  acc.colors.push(tipCol[0], tipCol[1], tipCol[2]);

  const N = 6;
  for (let i = 0; i < rings - 1; i++) {
    const a = baseVertex + i * N;
    const b = baseVertex + (i + 1) * N;
    for (let k = 0; k < N; k++) {
      const kn = (k + 1) % N;
      acc.indices.push(a + k, b + k, b + kn);
      acc.indices.push(a + k, b + kn, a + kn);
    }
  }

  // Cap root
  for (let k = 1; k < N - 1; k++) {
    acc.indices.push(baseVertex, baseVertex + k + 1, baseVertex + k);
  }

  // Close tip cone
  const lastRing = baseVertex + (rings - 1) * N;
  for (let k = 0; k < N; k++) {
    const kn = (k + 1) % N;
    acc.indices.push(lastRing + k, tipIdx, lastRing + kn);
  }
}

/**
 * Adds a full, sculpted anime hair crown dome seated snugly over the skull and upper forehead
 * so the silhouette is smooth, lush, and completely free of scalp gaps.
 */
function addHairCrown(
  acc: MeshAccumulator,
  hb: FaceLabBuildResult['headBounds'],
  primary: RGB,
  highlight: RGB,
  volume: number,
  backCoverage = 0.78,
): void {
  const cx = hb.center[0];
  // Seat center cleanly around skull mid-upper dome (slightly below eye-to-top midpoint)
  const cy = hb.eyeY + hb.radiusY * 0.24;
  const cz = hb.center[2] - hb.radiusZ * 0.1;

  const rx = hb.radiusX * (1.13 + (volume - 1) * 0.1);
  const ry = (hb.scalpTopY - cy) * (1.12 + (volume - 1) * 0.08);
  const rz = hb.radiusZ * (1.14 + (volume - 1) * 0.1);

  const uSteps = 28;
  const vSteps = 14;
  const baseIdx = acc.positions.length / 3;

  for (let iv = 0; iv <= vSteps; iv++) {
    const v = iv / vSteps; // 0 = crown apex, 1 = hairline / nape
    for (let iu = 0; iu <= uSteps; iu++) {
      const u = iu / uSteps;
      const theta = u * Math.PI * 2; // 0 = +Z front, PI = -Z back
      const frontFactor = Math.cos(theta); // +1 front, -1 back

      // Front dome comes down nicely to just above the eyebrows; sides & back wrap around the skull
      const maxPhi =
        frontFactor > 0
          ? Math.PI * (0.56 - frontFactor * 0.07)
          : Math.PI * (0.56 + (-frontFactor) * (backCoverage - 0.56));
      const phi = v * maxPhi;

      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      // Slight gentle anime hair fullness along sides
      const sideSwell = 1 + 0.05 * Math.sin(v * Math.PI) * Math.abs(Math.sin(theta));
      const x = cx + Math.sin(theta) * sinP * rx * sideSwell;
      const y = cy + cosP * ry;
      const z = cz + Math.cos(theta) * sinP * rz;

      // Smooth crown angel-ring highlight band around v=0.45
      const angel = Math.exp(-Math.pow((v - 0.44) / 0.14, 2)) * 0.16;
      const shade = 0.8 + 0.14 * (1 - v * 0.7) + (frontFactor < 0 ? -0.05 : 0.02);
      const col = mixRgb(scaleRgb(primary, shade), mixRgb(highlight, [1, 1, 1], 0.45), angel);
      acc.positions.push(x, y, z);
      acc.colors.push(col[0], col[1], col[2]);
    }
  }

  const stride = uSteps + 1;
  for (let iv = 0; iv < vSteps; iv++) {
    for (let iu = 0; iu < uSteps; iu++) {
      const a = baseIdx + iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      acc.indices.push(a, c, b);
      acc.indices.push(b, c, d);
    }
  }
}

function addHairTie(
  acc: MeshAccumulator,
  center: Vec3,
  radius: number,
  tube: number,
  color: RGB,
): void {
  const segU = 12;
  const segV = 6;
  const baseIdx = acc.positions.length / 3;
  for (let iu = 0; iu <= segU; iu++) {
    const a = (iu / segU) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let iv = 0; iv <= segV; iv++) {
      const b = (iv / segV) * Math.PI * 2;
      const r = radius + Math.cos(b) * tube;
      const x = center[0] + ca * r;
      const y = center[1] + sa * r;
      const z = center[2] + Math.sin(b) * tube;
      acc.positions.push(x, y, z);
      acc.colors.push(color[0], color[1], color[2]);
    }
  }
  const stride = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = baseIdx + iu * stride + iv;
      const b = a + stride;
      acc.indices.push(a, b, a + 1);
      acc.indices.push(a + 1, b, b + 1);
    }
  }
}

/**
 * Generates lush, overlapping anime front bangs seated cleanly into the hair crown
 * and curving smoothly over the forehead down to the brow/upper-lid line.
 */
function addBangs(
  acc: MeshAccumulator,
  hb: FaceLabBuildResult['headBounds'],
  primary: RGB,
  highlight: RGB,
  volume: number,
  bangLength: number,
  style: 'classic' | 'swept' | 'spiky' | 'parted',
): void {
  const rx = hb.radiusX;
  const ry = hb.radiusY;
  const rz = hb.radiusZ;
  const crownY = hb.scalpTopY + ry * 0.04;
  const foreZ = hb.foreheadZ + rz * 0.05;
  const browY = hb.eyeY + ry * 0.25;
  const tipBaseY = browY - ry * (0.28 * bangLength);

  // Overlapping curtain of 11 bangs (inner layer + sculpted front accent tufts)
  const count = style === 'spiky' ? 11 : 11;
  for (let i = 0; i < count; i++) {
    const f = (i / (count - 1)) * 2 - 1; // -1 .. +1
    const absF = Math.abs(f);
    // Curve along the curved frontal skull instead of flat plane
    const angle = f * 0.92; // radians around +Z
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    // Root tucked smoothly inside crown top so no floating loops ever stick up
    const rootX = hb.center[0] + sinA * rx * 0.36;
    const rootY = crownY - absF * ry * 0.04;
    const rootZ = hb.center[2] + rz * (0.26 + cosA * 0.14);

    let sweepX = hb.center[0] + sinA * rx * 1.04;
    let tipY = tipBaseY - absF * ry * 0.08 + (i % 2 === 0 ? -0.025 : 0.03) * ry;

    if (style === 'swept') {
      sweepX += rx * 0.22;
      tipY += f * ry * 0.11;
    } else if (style === 'parted') {
      // Soft natural center/off-center anime parting
      const partSide = f >= -0.08 ? 1 : -1;
      sweepX += partSide * rx * (0.14 * (1 - absF * 0.4));
      tipY -= absF * ry * 0.12;
      if (Math.abs(f) < 0.16) tipY += ry * 0.06;
    } else if (style === 'spiky') {
      sweepX += (i % 2 === 0 ? 1 : -1) * rx * 0.07;
      tipY += (i % 2 === 0 ? -0.07 : 0.08) * ry;
    }

    const curveZ = hb.center[2] + cosA * (foreZ - hb.center[2] + rz * 0.1);
    const p0: Vec3 = [rootX, rootY, rootZ];
    const p1: Vec3 = [
      rootX * 0.35 + sweepX * 0.65,
      crownY - ry * (0.22 + absF * 0.06),
      curveZ + rz * 0.07,
    ];
    const p2: Vec3 = [
      sweepX * 0.96,
      (browY + tipY) * 0.54,
      curveZ + rz * 0.04,
    ];
    const p3: Vec3 = [
      sweepX,
      tipY,
      curveZ - rz * (0.01 + absF * 0.05) + (style === 'spiky' ? rz * 0.06 : 0),
    ];

    const w = rx * (0.42 + (1 - absF) * 0.08) * volume * (style === 'spiky' ? 0.85 : 1.0);
    const thick = rz * 0.16 * volume;

    addHairStrand(acc, {
      points: [p0, p1, p2, p3],
      width: w,
      thickness: thick,
      outwardHint: normalize3([sinA * 0.85, 0.25, Math.max(0.25, cosA)]),
      primary,
      highlight,
      tipTaperStart: 0.55,
      segments: 9,
    });
  }
}

/**
 * Adds fuller cheek- and jaw-framing anime side locks tucked seamlessly into the crown.
 */
function addSideFramingLocks(
  acc: MeshAccumulator,
  hb: FaceLabBuildResult['headBounds'],
  primary: RGB,
  highlight: RGB,
  volume: number,
  dropLen: number,
  curlIn = true,
): void {
  const rx = hb.radiusX;
  const ry = hb.radiusY;
  const rz = hb.radiusZ;
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const zOff = k === 0 ? 0.42 : k === 1 ? 0.16 : -0.14;
      const xMult = k === 0 ? 1.04 : k === 1 ? 1.14 : 1.18;
      const len = dropLen * (k === 0 ? 0.92 : k === 1 ? 1.05 : 1.12);

      const p0: Vec3 = [
        hb.center[0] + side * rx * 0.46,
        hb.scalpTopY - ry * 0.02,
        hb.center[2] + rz * (zOff * 0.4),
      ];
      const p1: Vec3 = [
        hb.center[0] + side * rx * (xMult + 0.06 * volume),
        hb.eyeY + ry * 0.2,
        hb.center[2] + rz * (zOff + 0.14),
      ];
      const p2: Vec3 = [
        hb.center[0] + side * rx * (xMult + (curlIn ? 0.02 : 0.08)),
        hb.chinY - len * 0.3,
        hb.center[2] + rz * (zOff + 0.04),
      ];
      const p3: Vec3 = [
        hb.center[0] + side * rx * (curlIn ? 0.78 : 1.24),
        hb.chinY - len,
        hb.center[2] + rz * (zOff + (curlIn ? 0.18 : -0.04)),
      ];

      addHairStrand(acc, {
        points: [p0, p1, p2, p3],
        width: rx * 0.46 * volume,
        thickness: rz * 0.18 * volume,
        outwardHint: normalize3([side * 0.92, 0.12, zOff * 0.6]),
        primary,
        highlight,
        tipTaperStart: 0.56,
        segments: 10,
      });
    }
  }
}

/**
 * Generates a procedural sculpted anime hairstyle anchored cleanly to the fitted character's head.
 */
export function generateHairMesh(
  hair: HairConfig,
  headBounds: FaceLabBuildResult['headBounds'],
  headBoneIndex: number,
  chunkiness = 1.0,
): BuiltMeshPart | null {
  if (hair.style === 'none') return null;

  const acc = createAcc();
  const primary = hexToRgb01(hair.primaryColor);
  const highlight = hexToRgb01(hair.highlightColor);
  const vol = hair.volume * chunkiness;
  const len = hair.length;
  const rx = headBounds.radiusX;
  const ry = headBounds.radiusY;
  const rz = headBounds.radiusZ;

  // Lush base hair crown dome covering skull & upper hairline without gaps
  addHairCrown(
    acc,
    headBounds,
    primary,
    highlight,
    vol,
    hair.style === 'ponytail' || hair.style === 'pixie' ? 0.84 : 0.78,
  );

  switch (hair.style) {
    case 'layered-bob': {
      addBangs(acc, headBounds, primary, highlight, vol * 0.98, hair.bangLength * 0.98, 'parted');
      addSideFramingLocks(acc, headBounds, primary, highlight, vol * 1.02, ry * 0.34 * len, false);

      // Dense overlapping chin-length bob with gentle outward-flicked tips (matches 5'6" ref sheet)
      const count = 18;
      const tipY = headBounds.chinY - ry * (0.28 * len);
      for (let i = 0; i < count; i++) {
        const f = (i / (count - 1)) * 2 - 1;
        const angle = Math.PI + f * Math.PI * 0.64;
        const sx = Math.sin(angle);
        const sz = Math.cos(angle);
        const midBulge = 1.24 + (vol - 1) * 0.14;
        const flickOut = 1.32 + (i % 2 === 0 ? 0.09 : -0.02);

        const p0: Vec3 = [headBounds.center[0] + sx * rx * 0.42, headBounds.scalpTopY, headBounds.center[2] + sz * rz * 0.42];
        const p1: Vec3 = [headBounds.center[0] + sx * rx * midBulge, headBounds.eyeY + ry * 0.16, headBounds.center[2] + sz * rz * midBulge];
        const p2: Vec3 = [headBounds.center[0] + sx * rx * (midBulge * 0.96), headBounds.chinY + ry * 0.06, headBounds.center[2] + sz * rz * (midBulge * 0.96)];
        const p3: Vec3 = [
          headBounds.center[0] + sx * rx * flickOut,
          tipY + (i % 3 === 0 ? ry * 0.06 : 0),
          headBounds.center[2] + sz * rz * (flickOut * 0.98),
        ];

        addHairStrand(acc, {
          points: [p0, p1, p2, p3],
          width: rx * 0.48 * vol,
          thickness: rz * 0.2 * vol,
          outwardHint: normalize3([sx, 0.12, sz]),
          primary,
          highlight,
          tipTaperStart: 0.6,
          segments: 10,
        });
      }

      // Twin parallel dark hairpins seated snugly on the left-temple hair (+X side)
      const clipCol: RGB = [0.14, 0.13, 0.15];
      for (const offsetIdx of [0, 1]) {
        const dy = offsetIdx * ry * 0.075;
        const pA: Vec3 = [
          headBounds.center[0] + rx * 0.86,
          headBounds.eyeY + ry * 0.44 - dy,
          headBounds.center[2] + rz * 0.86,
        ];
        const pB: Vec3 = [
          headBounds.center[0] + rx * 1.14,
          headBounds.eyeY + ry * 0.34 - dy,
          headBounds.center[2] + rz * 0.56,
        ];
        addHairStrand(acc, {
          points: [pA, pB],
          width: rx * 0.062,
          thickness: rz * 0.05,
          outwardHint: normalize3([0.85, 0.25, 0.55]),
          primary: clipCol,
          highlight: [0.28, 0.27, 0.31],
          rootShade: 0.95,
          tipTaperStart: 0.92,
          segments: 3,
        });
      }
      break;
    }

    case 'long-straight': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength, 'classic');
      addSideFramingLocks(acc, headBounds, primary, highlight, vol, ry * 0.95 * len, true);

      const backCount = 16;
      const dropY = headBounds.chinY - ry * (2.5 * len);
      for (let i = 0; i < backCount; i++) {
        const f = (i / (backCount - 1)) * 2 - 1;
        const angle = Math.PI + f * Math.PI * 0.56;
        const sx = Math.sin(angle);
        const sz = Math.cos(angle);
        const flare = 1.16 + Math.abs(f) * 0.1 + (vol - 1) * 0.14;
        const lengthMod = 1 - Math.abs(f) * 0.14;
        const tipY = headBounds.chinY + (dropY - headBounds.chinY) * lengthMod;

        const p0: Vec3 = [headBounds.center[0] + sx * rx * 0.45, headBounds.scalpTopY, headBounds.center[2] + sz * rz * 0.45];
        const p1: Vec3 = [headBounds.center[0] + sx * rx * (flare + 0.08), headBounds.eyeY + ry * 0.14, headBounds.center[2] + sz * rz * (flare + 0.1)];
        const p2: Vec3 = [headBounds.center[0] + sx * rx * (flare + 0.16), (headBounds.chinY + tipY) * 0.5, headBounds.center[2] + sz * rz * (flare + 0.22)];
        const p3: Vec3 = [headBounds.center[0] + sx * rx * (flare + 0.08), tipY, headBounds.center[2] + sz * rz * (flare + 0.32)];

        addHairStrand(acc, {
          points: [p0, p1, p2, p3],
          width: rx * 0.52 * vol,
          thickness: rz * 0.2 * vol,
          outwardHint: normalize3([sx, 0.08, sz]),
          primary,
          highlight,
          segments: 12,
        });
      }
      break;
    }

    case 'bob': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength, 'parted');
      addSideFramingLocks(acc, headBounds, primary, highlight, vol, ry * 0.3 * len, true);

      const bobCount = 16;
      const tipY = headBounds.chinY - ry * (0.26 * len);
      for (let i = 0; i < bobCount; i++) {
        const f = (i / (bobCount - 1)) * 2 - 1;
        const angle = Math.PI + f * Math.PI * 0.6;
        const sx = Math.sin(angle);
        const sz = Math.cos(angle);
        const bulge = 1.25 + (vol - 1) * 0.15;

        const p0: Vec3 = [headBounds.center[0] + sx * rx * 0.4, headBounds.scalpTopY, headBounds.center[2] + sz * rz * 0.4];
        const p1: Vec3 = [headBounds.center[0] + sx * rx * bulge, headBounds.eyeY + ry * 0.14, headBounds.center[2] + sz * rz * bulge];
        const p2: Vec3 = [headBounds.center[0] + sx * rx * (bulge * 1.02), headBounds.chinY + ry * 0.08, headBounds.center[2] + sz * rz * (bulge * 0.98)];
        const p3: Vec3 = [headBounds.center[0] + sx * rx * 0.9, tipY, headBounds.center[2] + sz * rz * 0.9];

        addHairStrand(acc, {
          points: [p0, p1, p2, p3],
          width: rx * 0.5 * vol,
          thickness: rz * 0.2 * vol,
          outwardHint: normalize3([sx, 0.1, sz]),
          primary,
          highlight,
          segments: 10,
        });
      }
      break;
    }

    case 'ponytail': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength, 'classic');
      addSideFramingLocks(acc, headBounds, primary, highlight, vol, ry * 0.55 * len, true);

      const knot: Vec3 = [
        headBounds.center[0],
        headBounds.scalpTopY - ry * 0.18,
        headBounds.backZ - rz * 0.22,
      ];
      addHairTie(acc, knot, rx * 0.24 * vol, rx * 0.065, mixRgb(highlight, [0.95, 0.35, 0.4], 0.5));

      const tailCount = 11;
      for (let i = 0; i < tailCount; i++) {
        const a = (i / tailCount) * Math.PI * 2;
        const spreadX = Math.cos(a) * rx * 0.58 * vol;
        const spreadZ = Math.sin(a) * rz * 0.24 * vol;
        const drop = ry * (2.35 * len) * (0.85 + 0.15 * Math.cos(a));

        const p0: Vec3 = [knot[0] + spreadX * 0.15, knot[1], knot[2]];
        const p1: Vec3 = [knot[0] + spreadX * 0.9, knot[1] + ry * 0.32, knot[2] - rz * 0.72 + spreadZ];
        const p2: Vec3 = [knot[0] + spreadX * 1.2, knot[1] - drop * 0.45, knot[2] - rz * 1.05 + spreadZ * 1.2];
        const p3: Vec3 = [knot[0] + spreadX * 0.8, knot[1] - drop, knot[2] - rz * 0.72 + spreadZ];

        addHairStrand(acc, {
          points: [p0, p1, p2, p3],
          width: rx * 0.44 * vol,
          thickness: rz * 0.2 * vol,
          outwardHint: normalize3([Math.cos(a) * 0.6, 0.25, -1]),
          primary,
          highlight,
          segments: 12,
        });
      }
      break;
    }

    case 'twintails': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength, 'parted');
      addSideFramingLocks(acc, headBounds, primary, highlight, vol, ry * 0.5 * len, true);

      for (const side of [-1, 1]) {
        const knot: Vec3 = [
          headBounds.center[0] + side * rx * 1.06,
          headBounds.scalpTopY - ry * 0.22,
          headBounds.center[2] - rz * 0.34,
        ];
        addHairTie(acc, knot, rx * 0.2 * vol, rx * 0.06, mixRgb(highlight, [0.95, 0.45, 0.55], 0.5));

        const strands = 7;
        for (let i = 0; i < strands; i++) {
          const a = (i / strands) * Math.PI * 2;
          const offX = Math.cos(a) * rx * 0.3 * vol;
          const offZ = Math.sin(a) * rz * 0.3 * vol;
          const drop = ry * (2.5 * len) * (0.88 + 0.12 * Math.sin(a));

          const p0: Vec3 = [knot[0], knot[1], knot[2]];
          const p1: Vec3 = [knot[0] + side * rx * 0.72 + offX * 0.6, knot[1] + ry * 0.24, knot[2] - rz * 0.18 + offZ];
          const p2: Vec3 = [knot[0] + side * rx * 1.08 + offX, knot[1] - drop * 0.45, knot[2] - rz * 0.14 + offZ * 1.2];
          const p3: Vec3 = [knot[0] + side * rx * 0.76 + offX * 0.7, knot[1] - drop, knot[2] + offZ * 0.8];

          addHairStrand(acc, {
            points: [p0, p1, p2, p3],
            width: rx * 0.4 * vol,
            thickness: rz * 0.18 * vol,
            outwardHint: normalize3([side * 0.9, 0.2, -0.3]),
            primary,
            highlight,
            segments: 12,
          });
        }
      }
      break;
    }

    case 'short-layered': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength * 0.92, 'spiky');

      const layers = [
        { count: 12, elev: 0.76, reach: 1.32, drop: 0.48 * len, w: 0.42 },
        { count: 14, elev: 0.44, reach: 1.26, drop: 0.86 * len, w: 0.44 },
        { count: 10, elev: 0.16, reach: 1.16, drop: 0.96 * len, w: 0.4 },
      ];
      for (const layer of layers) {
        for (let i = 0; i < layer.count; i++) {
          const f = (i / (layer.count - 1)) * 2 - 1;
          const angle = Math.PI + f * Math.PI * 0.68;
          const sx = Math.sin(angle);
          const sz = Math.cos(angle);
          const jitter = (i % 2 === 0 ? 1 : -1) * 0.08;

          const startY = headBounds.center[1] + ry * layer.elev;
          const p0: Vec3 = [headBounds.center[0] + sx * rx * 0.55, startY, headBounds.center[2] + sz * rz * 0.55];
          const p1: Vec3 = [
            headBounds.center[0] + sx * rx * (layer.reach + jitter) * (0.94 + vol * 0.08),
            startY - ry * 0.1,
            headBounds.center[2] + sz * rz * (layer.reach + jitter),
          ];
          const p2: Vec3 = [
            headBounds.center[0] + sx * rx * (layer.reach + 0.08),
            startY - ry * layer.drop * 0.6,
            headBounds.center[2] + sz * rz * (layer.reach + 0.06),
          ];
          const p3: Vec3 = [
            headBounds.center[0] + sx * rx * (layer.reach * 0.96 + 0.12),
            startY - ry * layer.drop,
            headBounds.center[2] + sz * rz * (layer.reach * 0.96 + 0.1),
          ];

          addHairStrand(acc, {
            points: [p0, p1, p2, p3],
            width: rx * layer.w * vol,
            thickness: rz * 0.18 * vol,
            outwardHint: normalize3([sx, 0.25, sz]),
            primary,
            highlight,
            segments: 8,
          });
        }
      }
      break;
    }

    case 'wolf-cut': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength, 'spiky');
      addSideFramingLocks(acc, headBounds, primary, highlight, vol, ry * 0.85 * len, false);

      for (const tier of [0, 1]) {
        const count = tier === 0 ? 13 : 14;
        const drop = tier === 0 ? ry * (0.65 * len) : ry * (1.55 * len);
        for (let i = 0; i < count; i++) {
          const f = (i / (count - 1)) * 2 - 1;
          const angle = Math.PI + f * Math.PI * 0.6;
          const sx = Math.sin(angle);
          const sz = Math.cos(angle);
          const midReach = tier === 0 ? 1.24 : 1.18;
          const tipFlare = tier === 0 ? 1.34 : 1.4;

          const p0: Vec3 = [headBounds.center[0] + sx * rx * 0.45, headBounds.scalpTopY - ry * (tier * 0.1), headBounds.center[2] + sz * rz * 0.45];
          const p1: Vec3 = [headBounds.center[0] + sx * rx * midReach, headBounds.eyeY, headBounds.center[2] + sz * rz * midReach];
          const p2: Vec3 = [headBounds.center[0] + sx * rx * (midReach * 0.96), headBounds.chinY - drop * 0.45, headBounds.center[2] + sz * rz * (midReach * 1.02)];
          const p3: Vec3 = [headBounds.center[0] + sx * rx * tipFlare, headBounds.chinY - drop, headBounds.center[2] + sz * rz * (tipFlare + 0.12)];

          addHairStrand(acc, {
            points: [p0, p1, p2, p3],
            width: rx * (tier === 0 ? 0.42 : 0.46) * vol,
            thickness: rz * 0.18 * vol,
            outwardHint: normalize3([sx, 0.12, sz]),
            primary,
            highlight,
            segments: 10,
          });
        }
      }
      break;
    }

    case 'pixie': {
      addBangs(acc, headBounds, primary, highlight, vol, hair.bangLength * 0.88, 'swept');
      const count = 14;
      for (let i = 0; i < count; i++) {
        const f = (i / (count - 1)) * 2 - 1;
        const angle = Math.PI + f * Math.PI * 0.64;
        const sx = Math.sin(angle);
        const sz = Math.cos(angle);
        const reach = 1.15 + (vol - 1) * 0.1;

        const p0: Vec3 = [headBounds.center[0] + sx * rx * 0.45, headBounds.scalpTopY, headBounds.center[2] + sz * rz * 0.45];
        const p1: Vec3 = [headBounds.center[0] + sx * rx * reach, headBounds.eyeY + ry * 0.18, headBounds.center[2] + sz * rz * reach];
        const p2: Vec3 = [headBounds.center[0] + sx * rx * (reach * 0.98), headBounds.eyeY - ry * 0.25, headBounds.center[2] + sz * rz * (reach * 0.98)];
        const p3: Vec3 = [headBounds.center[0] + sx * rx * 0.88, headBounds.chinY + ry * (0.12 - 0.15 * len), headBounds.center[2] + sz * rz * 0.88];

        addHairStrand(acc, {
          points: [p0, p1, p2, p3],
          width: rx * 0.44 * vol,
          thickness: rz * 0.16 * vol,
          outwardHint: normalize3([sx, 0.15, sz]),
          primary,
          highlight,
          segments: 8,
        });
      }
      break;
    }
  }

  const positions = new Float32Array(acc.positions);
  const colors = new Float32Array(acc.colors);
  const indices = new Uint32Array(acc.indices);
  const normals = computeVertexNormals(positions, indices);
  const { joints, weights } = createRigidSkinBuffers(positions.length / 3, headBoneIndex);

  return {
    name: `Hair_${hair.style}`,
    category: 'hair',
    materialSlot: 'character',
    positions,
    normals,
    colors,
    indices,
    joints,
    weights,
  };
}
