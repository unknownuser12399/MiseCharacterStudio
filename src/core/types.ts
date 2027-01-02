export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export type RGB = [number, number, number];

export type HairStyleId =
  | 'layered-bob'
  | 'long-straight'
  | 'bob'
  | 'ponytail'
  | 'twintails'
  | 'short-layered'
  | 'wolf-cut'
  | 'pixie'
  | 'none';

export type TopStyleId = 'basewear' | 'blazer' | 'tshirt' | 'sailor' | 'hoodie' | 'tunic';
export type BottomStyleId = 'basewear' | 'skirt' | 'shorts' | 'pants';
export type FootwearStyleId = 'barefoot' | 'sneakers' | 'boots' | 'loafers';
export type PosePresetId = 'Relaxed' | 'A' | 'T' | 'Hero' | 'Wide';
export type LodLevel = 0 | 1 | 2;

export interface FaceParams {
  // Proportions & Silhouette
  height: number;
  jaw: number;
  cheek: number;
  cheekY: number;
  temple: number;
  taper: number;
  chinEase: number;
  cheekSoft: number;
  profileArc: number;
  chinRound: number;
  // Eyes & Brows
  eyeX: number;
  eyeW: number;
  eyeH: number;
  slant: number;
  corner: number;
  blink: number;
  arch: number;
  irisW: number;
  pupil: number;
  lash: number;
  browY: number;
  browTilt: number;
  browArch: number;
  browBulk: number;
  // Nose & Mouth
  noseAt: number;
  nose: number;
  bridge: number;
  mouthAt: number;
  mouth: number;
  smile: number;
  lip: number;
  mouthGap: number;
  // Ears
  earLength: number;
  earHeight: number;
  earPoint: number;
}

export interface BodyParams {
  heightCm: number;
  headSize: number;
  frame: number;
  neck: number;
  neckWidth: number;
  torso: number;
  shoulder: number;
  rib: number;
  breast: number;
  waist: number;
  pelvis: number;
  glutes: number;
  arm: number;
  armWidth: number;
  hand: number;
  leg: number;
  legWidth: number;
  thighWidth: number;
  shinWidth: number;
  foot: number;
}

export interface HairConfig {
  style: HairStyleId;
  length: number;      // 0.5 .. 1.6
  volume: number;      // 0.6 .. 1.5
  bangLength: number;  // 0.5 .. 1.4
  primaryColor: string;
  highlightColor: string;
}

export interface OutfitConfig {
  top: TopStyleId;
  bottom: BottomStyleId;
  footwear: FootwearStyleId;
  topColor: string;
  topAccentColor: string;
  bottomColor: string;
  footwearColor: string;
  basewearColor: string;
  cullHiddenSkin: boolean;
}

export interface PaletteConfig {
  skin: string;
  iris: string;
  liner: string;
  lip: string;
}

/**
 * Reusable project/game art style (maps to style.json in docs/designs/first-build.md).
 */
export interface StyleConfig {
  format: 'mise-style/v1';
  id: string;
  name: string;
  description: string;
  outlineWidth: number;
  toonBands: number;
  faceDefaults: Partial<FaceParams>;
  bodyDefaults: Partial<BodyParams>;
  hairChunkiness: number;
  paletteDefaults: PaletteConfig;
}

/**
 * Individual character configuration storing signed deltas from its StyleConfig (character.json).
 */
export interface CharacterConfig {
  format: 'mise-character/v1';
  id: string;
  name: string;
  archetype: string;
  styleId: string;
  faceDeltas: Partial<FaceParams>;
  bodyDeltas: Partial<BodyParams>;
  palette: PaletteConfig;
  hair: HairConfig;
  outfit: OutfitConfig;
  pose: PosePresetId;
}

export interface SkinInfluence {
  joints: [number, number, number, number];
  weights: [number, number, number, number];
}

export interface RigBone {
  name: string;
  mixamoName: string;
  unityHumanoidName: string;
  parent: number;
  position: Vec3;
  rotation: [number, number, number, number]; // xyzw quaternion
}

export interface BuiltMeshPart {
  name: string;
  category: 'head' | 'body' | 'hair' | 'outfit' | 'eyes';
  materialSlot: 'character' | 'iris';
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array; // linear or sRGB 0..1 RGB per vertex
  uvs?: Float32Array;
  indices: Uint32Array;
  joints: Uint16Array;  // 4 joint indices per vertex
  weights: Float32Array; // 4 weights per vertex
  irisTextureRgb?: Uint8Array; // 256x256 RGB texture for iris slot
}

export interface BudgetLimitCheck {
  label: string;
  current: number;
  limit: number;
  unit: string;
  ok: boolean;
  source?: string;
}

export interface BudgetReport {
  totalTriangles: number;
  headTriangles: number;
  hairTriangles: number;
  bodyAndOutfitTriangles: number;
  materialCount: number;
  boneCount: number;
  maxWeightsPerVertex: number;
  estimatedGlbKb: number;
  allWithinLimits: boolean;
  checks: BudgetLimitCheck[];
}

export interface BuiltCharacter {
  config: CharacterConfig;
  style: StyleConfig;
  resolvedFace: FaceParams;
  resolvedBody: BodyParams;
  parts: BuiltMeshPart[];
  bones: RigBone[];
  budget: BudgetReport;
  lodLevel: LodLevel;
  buildTimeMs: number;
}

export interface CharacterPreset {
  id: string;
  name: string;
  tagline: string;
  swatchColors: [string, string, string];
  character: CharacterConfig;
}
