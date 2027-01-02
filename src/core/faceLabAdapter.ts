// Clean TypeScript adapter around the vendored Face Lab & Wrap runtime
// Source: toyxyz/Anime-Character-AI-Guide (MIT code / CC BY 4.0 base data)

import SurfaceLab from '../../vendor/face-lab/engine/model.js';
import DepthPrior from '../../vendor/face-lab/engine/depth.js';
import HeadWrap from '../../vendor/face-lab/wrap/wrap.js';
import BodyFit from '../../vendor/face-lab/wrap/body.js';
import BodyCurves from '../../vendor/face-lab/wrap/curves.js';
import StandingRig from '../../vendor/face-lab/wrap/rig.js';
import SoftVolume from '../../vendor/face-lab/wrap/volume.js';

import priorData from '../../vendor/face-lab/engine/prior.json';
import libraryData from '../../vendor/face-lab/engine/library.json';
import seamRatiosData from '../../vendor/face-lab/engine/seamRatios.json';
import templateData from '../../vendor/face-lab/wrap/template.json';
import bindingData from '../../vendor/face-lab/wrap/binding.json';

import type { BodyParams, FaceParams, PaletteConfig, RGB, Vec3 } from './types';

// Ensure Face Lab's browser-mode global lookups work identically under Vite/ESM & Node
const g = globalThis as Record<string, unknown>;
if (typeof g.BodyCurves !== 'function') g.BodyCurves = BodyCurves;
if (typeof g.StandingRig !== 'function') g.StandingRig = StandingRig;
if (typeof g.SoftVolume !== 'function') g.SoftVolume = SoftVolume;

export interface FaceLabEngine {
  lab: any;
  depthPrior: any;
  solver: any;
  bodyFit: any;
  rig: any;
}

let cachedEngine: FaceLabEngine | null = null;

export function getFaceLabEngine(): FaceLabEngine {
  if (cachedEngine) return cachedEngine;
  const lab = SurfaceLab(priorData);
  const depthPrior = DepthPrior(lab, libraryData, seamRatiosData);
  const solver = HeadWrap(templateData, lab, bindingData);
  const bodyFit = BodyFit(solver, bindingData, templateData);
  const rig = StandingRig();
  cachedEngine = { lab, depthPrior, solver, bodyFit, rig };
  return cachedEngine;
}

export function hexToRgb01(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(num)) return [0.9, 0.8, 0.75];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export function rgb01ToHex(rgb: RGB): string {
  const ch = rgb.map((v) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${ch.join('')}`;
}

export function getDefaultFaceParams(): FaceParams {
  const { lab } = getFaceLabEngine();
  return {
    height: lab.base.height,
    jaw: lab.base.jaw,
    cheek: lab.base.cheek,
    cheekY: lab.base.cheekY,
    temple: lab.base.temple,
    taper: lab.base.taper,
    chinEase: lab.base.chinEase,
    cheekSoft: lab.details.cheekSoft,
    profileArc: 0.35,
    chinRound: lab.details.chinRound,
    eyeX: lab.base.eyeX,
    eyeW: lab.base.eyeW,
    eyeH: lab.base.eyeH,
    slant: lab.base.slant,
    corner: lab.base.corner,
    blink: 0,
    arch: lab.base.arch,
    irisW: lab.base.irisW,
    pupil: lab.base.pupil,
    lash: lab.base.lash,
    browY: lab.base.browY,
    browTilt: lab.base.browTilt,
    browArch: lab.base.browArch,
    browBulk: 0.04,
    noseAt: lab.base.noseAt,
    nose: lab.base.nose,
    bridge: lab.base.bridge,
    mouthAt: lab.base.mouthAt,
    mouth: lab.base.mouth,
    smile: lab.base.smile,
    lip: lab.base.lip,
    mouthGap: 0,
    earLength: lab.details.earLength,
    earHeight: lab.details.earHeight,
    earPoint: 0,
  };
}

export function getDefaultBodyParams(): BodyParams {
  return {
    heightCm: 162,
    headSize: 1.0,
    frame: 1.0,
    neck: 1.0,
    neckWidth: 1.0,
    torso: 1.0,
    shoulder: 1.0,
    rib: 1.0,
    breast: 1.0,
    waist: 1.0,
    pelvis: 1.0,
    glutes: 1.0,
    arm: 1.0,
    armWidth: 1.0,
    hand: 1.0,
    leg: 1.0,
    legWidth: 1.0,
    thighWidth: 1.0,
    shinWidth: 1.0,
    foot: 1.0,
  };
}

export function clampFaceParams(raw: FaceParams): FaceParams {
  const { lab } = getFaceLabEngine();
  const out = { ...raw };
  for (const key of Object.keys(out) as Array<keyof FaceParams>) {
    const b = lab.bounds[key] ?? lab.detailBounds[key];
    if (Array.isArray(b) && b.length === 2) {
      out[key] = Math.max(b[0], Math.min(b[1], out[key]));
    }
  }
  return out;
}

export function clampBodyParams(raw: BodyParams): BodyParams {
  const { bodyFit } = getFaceLabEngine();
  const fieldMap = new Map<string, [number, number]>(
    bodyFit.fields.map((f: [string, string, number, number]) => [f[0], [f[2], f[3]]]),
  );
  const out = { ...raw };
  for (const key of Object.keys(out) as Array<keyof BodyParams>) {
    const range = fieldMap.get(key);
    if (range) {
      out[key] = Math.max(range[0], Math.min(range[1], out[key]));
    }
  }
  return out;
}

export interface FaceLabBuildResult {
  connected: any;
  appearance: any;
  rawSkin: any;
  headFit: any;
  headBounds: {
    min: Vec3;
    max: Vec3;
    center: Vec3;
    radiusX: number;
    radiusY: number;
    radiusZ: number;
    scalpTopY: number;
    foreheadZ: number;
    backZ: number;
    eyeY: number;
    chinY: number;
    neckY: number;
  };
}

/**
 * Generates the fitted anime head + stitched full-body mesh + raw Face Lab rig.
 */
export function buildFaceLabCharacter(
  face: FaceParams,
  body: BodyParams,
  stage: 'low' | 'final' = 'final',
): FaceLabBuildResult {
  const { lab, depthPrior, solver, bodyFit, rig } = getFaceLabEngine();

  const clampedFace = clampFaceParams(face);
  const clampedBody = clampBodyParams(body);

  const limited = lab.limit({
    ears: 1,
    ...clampedFace,
  });

  // Preserve custom ear parameters while filling any missing auricle priors
  const earFixed = Object.keys(clampedFace);
  const withEar = depthPrior.presetEar(limited, { fixed: earFixed }).p;
  const faceModel = lab.build(withEar, 0);

  const lowHead = solver.fitLow(faceModel);
  const bodyInput: Record<string, number> = {
    heightCm: clampedBody.heightCm,
    headSize: clampedBody.headSize,
    frame: clampedBody.frame,
    neck: clampedBody.neck,
    neckWidth: clampedBody.neckWidth,
    torso: clampedBody.torso,
    shoulder: clampedBody.shoulder,
    rib: clampedBody.rib,
    breast: clampedBody.breast,
    waist: clampedBody.waist,
    pelvis: clampedBody.pelvis,
    glutes: clampedBody.glutes,
    arm: clampedBody.arm,
    armWidth: clampedBody.armWidth,
    hand: clampedBody.hand,
    leg: clampedBody.leg,
    legWidth: clampedBody.legWidth,
    thighWidth: clampedBody.thighWidth,
    shinWidth: clampedBody.shinWidth,
    foot: clampedBody.foot,
  };

  const fitted = bodyFit.fit(lowHead, bodyInput, stage);
  const connected = solver.connect(fitted, bindingData);
  const rawSkin = rig.bind(connected);
  const appearance = solver.appearance(connected);

  // Measure world-space head & scalp landmarks directly from the fitted vertices
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const scalpVerts = new Set<number>();
  const headVerts = new Set<number>();
  const faceRegions = new Set(['scalp', 'back', 'side', 'face', 'eye', 'nose', 'mouth', 'ear', 'lid', 'under']);
  const scalpRegions = new Set(['scalp', 'back', 'side']);

  for (let fi = 0; fi < connected.f.length; fi++) {
    const reg = connected.regions[fi];
    if (faceRegions.has(reg)) {
      for (const vi of connected.f[fi]) headVerts.add(vi);
    }
    if (scalpRegions.has(reg)) {
      for (const vi of connected.f[fi]) scalpVerts.add(vi);
    }
  }

  for (const vi of headVerts) {
    const p = connected.positions[vi] as Vec3;
    for (let k = 0; k < 3; k++) {
      if (p[k] < min[k]) min[k] = p[k];
      if (p[k] > max[k]) max[k] = p[k];
    }
  }

  let scalpTopY = max[1];
  let backZ = min[2];
  for (const vi of scalpVerts) {
    const p = connected.positions[vi] as Vec3;
    if (p[1] > scalpTopY) scalpTopY = p[1];
    if (p[2] < backZ) backZ = p[2];
  }

  const headJoint = rawSkin.joints.find((j: any) => j.name === 'Head');
  const neckJoint = rawSkin.joints.find((j: any) => j.name === 'Neck');
  const center: Vec3 = [
    (min[0] + max[0]) * 0.5,
    (min[1] + max[1]) * 0.5,
    (min[2] + max[2]) * 0.5,
  ];

  // Eye height from left iris object in world space
  let eyeY = center[1] + (max[1] - min[1]) * 0.04;
  const irisObj = appearance.objs.find((o: any) => o.group === 'iris');
  if (irisObj && irisObj.v.length > 0) {
    let sumY = 0;
    for (const v of irisObj.v) sumY += connected.world(v)[1];
    eyeY = sumY / irisObj.v.length;
  }

  return {
    connected,
    appearance,
    rawSkin,
    headFit: fitted,
    headBounds: {
      min,
      max,
      center,
      radiusX: (max[0] - min[0]) * 0.5,
      radiusY: (max[1] - min[1]) * 0.5,
      radiusZ: (max[2] - min[2]) * 0.5,
      scalpTopY,
      foreheadZ: max[2],
      backZ,
      eyeY,
      chinY: min[1],
      neckY: neckJoint ? neckJoint.position[1] : headJoint ? headJoint.position[1] - 0.07 : min[1],
    },
  };
}

/**
 * Remaps Face Lab's native sRGB vertex pigments to the user's chosen skin / iris / liner / lip palette
 * while preserving subtle blush, shading, and iris gradients baked by Face Lab.
 */
export function tintVertexColor(
  baseRgb: RGB,
  group: string,
  palette: PaletteConfig,
  isLipRegion = false,
): RGB {
  if (group === 'white' || group === 'glint') return baseRgb;
  if (group === 'pupil') {
    const liner = hexToRgb01(palette.liner);
    return [liner[0] * 0.35, liner[1] * 0.35, liner[2] * 0.35];
  }
  if (group === 'ink') {
    const target = hexToRgb01(palette.liner);
    const luma = 0.299 * baseRgb[0] + 0.587 * baseRgb[1] + 0.114 * baseRgb[2];
    const shade = 0.65 + luma * 0.7;
    return [
      Math.min(1, target[0] * shade),
      Math.min(1, target[1] * shade),
      Math.min(1, target[2] * shade),
    ];
  }
  if (group === 'iris') {
    const target = hexToRgb01(palette.iris);
    // Preserve Face Lab's upper-dark / lower-bright anime iris gradient
    const lum = Math.max(0.05, 0.299 * baseRgb[0] + 0.587 * baseRgb[1] + 0.114 * baseRgb[2]);
    // Native palette 0 iris has average luma around 0.45
    const gain = Math.min(2.1, lum / 0.44);
    const highlightMix = Math.max(0, (lum - 0.65) * 1.4);
    return [
      Math.min(1, target[0] * gain * (1 - highlightMix) + highlightMix * 0.96),
      Math.min(1, target[1] * gain * (1 - highlightMix) + highlightMix * 0.98),
      Math.min(1, target[2] * gain * (1 - highlightMix) + highlightMix * 1.0),
    ];
  }
  if (group === 'skin' || group === 'lip') {
    // Native Face Lab palette 0 neutral skin tone is approx [0.965, 0.855, 0.79]
    const refSkin: RGB = [0.965, 0.855, 0.79];
    const targetSkin = hexToRgb01(palette.skin);
    const ratio: RGB = [
      baseRgb[0] / refSkin[0],
      baseRgb[1] / refSkin[1],
      baseRgb[2] / refSkin[2],
    ];
    let r = Math.min(1, Math.max(0, targetSkin[0] * ratio[0]));
    let g = Math.min(1, Math.max(0, targetSkin[1] * ratio[1]));
    let b = Math.min(1, Math.max(0, targetSkin[2] * ratio[2]));

    if (isLipRegion) {
      const lip = hexToRgb01(palette.lip);
      // Detect how much blush/lip pigment the vertex carries vs pure skin
      const redness = Math.max(0, Math.min(1, (ratio[0] - ratio[1]) * 4.5));
      const mix = 0.22 + redness * 0.55;
      r = r * (1 - mix) + lip[0] * mix;
      g = g * (1 - mix) + lip[1] * mix;
      b = b * (1 - mix) + lip[2] * mix;
    }
    return [r, g, b];
  }
  return baseRgb;
}

/**
 * Computes smooth vertex normals for an indexed triangle mesh.
 */
export function computeVertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;
    const ax = positions[i1] - positions[i0];
    const ay = positions[i1 + 1] - positions[i0 + 1];
    const az = positions[i1 + 2] - positions[i0 + 2];
    const bx = positions[i2] - positions[i0];
    const by = positions[i2 + 1] - positions[i0 + 1];
    const bz = positions[i2 + 2] - positions[i0 + 2];
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    normals[i0] += nx;
    normals[i0 + 1] += ny;
    normals[i0 + 2] += nz;
    normals[i1] += nx;
    normals[i1 + 1] += ny;
    normals[i1 + 2] += nz;
    normals[i2] += nx;
    normals[i2 + 1] += ny;
    normals[i2 + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-8) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i + 1] = 1;
    }
  }
  return normals;
}
