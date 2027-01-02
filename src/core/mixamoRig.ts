import type { PosePresetId, RigBone, Vec3 } from './types';

/**
 * Canonical 52-bone Mixamo / Unity Humanoid skeleton specification.
 * Fits strictly within Mise's <= 60 bone budget while keeping full finger articulation
 * and 1:1 mapping for both Mixamo animations and Unity Humanoid avatars.
 */
interface BoneSpec {
  sourceName: string;
  mixamoName: string;
  unityHumanoidName: string;
  parentMixamo: string | null;
}

const CANONICAL_BONES: BoneSpec[] = [
  { sourceName: 'Hips', mixamoName: 'mixamorig:Hips', unityHumanoidName: 'Hips', parentMixamo: null },
  { sourceName: 'Spine', mixamoName: 'mixamorig:Spine', unityHumanoidName: 'Spine', parentMixamo: 'mixamorig:Hips' },
  { sourceName: 'Chest', mixamoName: 'mixamorig:Spine2', unityHumanoidName: 'Chest', parentMixamo: 'mixamorig:Spine' },
  { sourceName: 'Neck', mixamoName: 'mixamorig:Neck', unityHumanoidName: 'Neck', parentMixamo: 'mixamorig:Spine2' },
  { sourceName: 'Head', mixamoName: 'mixamorig:Head', unityHumanoidName: 'Head', parentMixamo: 'mixamorig:Neck' },

  // Left arm + fingers
  { sourceName: 'LeftShoulder', mixamoName: 'mixamorig:LeftShoulder', unityHumanoidName: 'LeftShoulder', parentMixamo: 'mixamorig:Spine2' },
  { sourceName: 'LeftUpperArm', mixamoName: 'mixamorig:LeftArm', unityHumanoidName: 'LeftUpperArm', parentMixamo: 'mixamorig:LeftShoulder' },
  { sourceName: 'LeftLowerArm', mixamoName: 'mixamorig:LeftForeArm', unityHumanoidName: 'LeftLowerArm', parentMixamo: 'mixamorig:LeftArm' },
  { sourceName: 'LeftHand', mixamoName: 'mixamorig:LeftHand', unityHumanoidName: 'LeftHand', parentMixamo: 'mixamorig:LeftForeArm' },
  { sourceName: 'LeftThumbBase', mixamoName: 'mixamorig:LeftHandThumb1', unityHumanoidName: 'Left Thumb Proximal', parentMixamo: 'mixamorig:LeftHand' },
  { sourceName: 'LeftThumbMid', mixamoName: 'mixamorig:LeftHandThumb2', unityHumanoidName: 'Left Thumb Intermediate', parentMixamo: 'mixamorig:LeftHandThumb1' },
  { sourceName: 'LeftThumbTip', mixamoName: 'mixamorig:LeftHandThumb3', unityHumanoidName: 'Left Thumb Distal', parentMixamo: 'mixamorig:LeftHandThumb2' },
  { sourceName: 'LeftIndexBase', mixamoName: 'mixamorig:LeftHandIndex1', unityHumanoidName: 'Left Index Proximal', parentMixamo: 'mixamorig:LeftHand' },
  { sourceName: 'LeftIndexMid', mixamoName: 'mixamorig:LeftHandIndex2', unityHumanoidName: 'Left Index Intermediate', parentMixamo: 'mixamorig:LeftHandIndex1' },
  { sourceName: 'LeftIndexTip', mixamoName: 'mixamorig:LeftHandIndex3', unityHumanoidName: 'Left Index Distal', parentMixamo: 'mixamorig:LeftHandIndex2' },
  { sourceName: 'LeftMiddleBase', mixamoName: 'mixamorig:LeftHandMiddle1', unityHumanoidName: 'Left Middle Proximal', parentMixamo: 'mixamorig:LeftHand' },
  { sourceName: 'LeftMiddleMid', mixamoName: 'mixamorig:LeftHandMiddle2', unityHumanoidName: 'Left Middle Intermediate', parentMixamo: 'mixamorig:LeftHandMiddle1' },
  { sourceName: 'LeftMiddleTip', mixamoName: 'mixamorig:LeftHandMiddle3', unityHumanoidName: 'Left Middle Distal', parentMixamo: 'mixamorig:LeftHandMiddle2' },
  { sourceName: 'LeftRingBase', mixamoName: 'mixamorig:LeftHandRing1', unityHumanoidName: 'Left Ring Proximal', parentMixamo: 'mixamorig:LeftHand' },
  { sourceName: 'LeftRingMid', mixamoName: 'mixamorig:LeftHandRing2', unityHumanoidName: 'Left Ring Intermediate', parentMixamo: 'mixamorig:LeftHandRing1' },
  { sourceName: 'LeftRingTip', mixamoName: 'mixamorig:LeftHandRing3', unityHumanoidName: 'Left Ring Distal', parentMixamo: 'mixamorig:LeftHandRing2' },
  { sourceName: 'LeftLittleBase', mixamoName: 'mixamorig:LeftHandPinky1', unityHumanoidName: 'Left Little Proximal', parentMixamo: 'mixamorig:LeftHand' },
  { sourceName: 'LeftLittleMid', mixamoName: 'mixamorig:LeftHandPinky2', unityHumanoidName: 'Left Little Intermediate', parentMixamo: 'mixamorig:LeftHandPinky1' },
  { sourceName: 'LeftLittleTip', mixamoName: 'mixamorig:LeftHandPinky3', unityHumanoidName: 'Left Little Distal', parentMixamo: 'mixamorig:LeftHandPinky2' },

  // Right arm + fingers
  { sourceName: 'RightShoulder', mixamoName: 'mixamorig:RightShoulder', unityHumanoidName: 'RightShoulder', parentMixamo: 'mixamorig:Spine2' },
  { sourceName: 'RightUpperArm', mixamoName: 'mixamorig:RightArm', unityHumanoidName: 'RightUpperArm', parentMixamo: 'mixamorig:RightShoulder' },
  { sourceName: 'RightLowerArm', mixamoName: 'mixamorig:RightForeArm', unityHumanoidName: 'RightLowerArm', parentMixamo: 'mixamorig:RightArm' },
  { sourceName: 'RightHand', mixamoName: 'mixamorig:RightHand', unityHumanoidName: 'RightHand', parentMixamo: 'mixamorig:RightForeArm' },
  { sourceName: 'RightThumbBase', mixamoName: 'mixamorig:RightHandThumb1', unityHumanoidName: 'Right Thumb Proximal', parentMixamo: 'mixamorig:RightHand' },
  { sourceName: 'RightThumbMid', mixamoName: 'mixamorig:RightHandThumb2', unityHumanoidName: 'Right Thumb Intermediate', parentMixamo: 'mixamorig:RightHandThumb1' },
  { sourceName: 'RightThumbTip', mixamoName: 'mixamorig:RightHandThumb3', unityHumanoidName: 'Right Thumb Distal', parentMixamo: 'mixamorig:RightHandThumb2' },
  { sourceName: 'RightIndexBase', mixamoName: 'mixamorig:RightHandIndex1', unityHumanoidName: 'Right Index Proximal', parentMixamo: 'mixamorig:RightHand' },
  { sourceName: 'RightIndexMid', mixamoName: 'mixamorig:RightHandIndex2', unityHumanoidName: 'Right Index Intermediate', parentMixamo: 'mixamorig:RightHandIndex1' },
  { sourceName: 'RightIndexTip', mixamoName: 'mixamorig:RightHandIndex3', unityHumanoidName: 'Right Index Distal', parentMixamo: 'mixamorig:RightHandIndex2' },
  { sourceName: 'RightMiddleBase', mixamoName: 'mixamorig:RightHandMiddle1', unityHumanoidName: 'Right Middle Proximal', parentMixamo: 'mixamorig:RightHand' },
  { sourceName: 'RightMiddleMid', mixamoName: 'mixamorig:RightHandMiddle2', unityHumanoidName: 'Right Middle Intermediate', parentMixamo: 'mixamorig:RightHandMiddle1' },
  { sourceName: 'RightMiddleTip', mixamoName: 'mixamorig:RightHandMiddle3', unityHumanoidName: 'Right Middle Distal', parentMixamo: 'mixamorig:RightHandMiddle2' },
  { sourceName: 'RightRingBase', mixamoName: 'mixamorig:RightHandRing1', unityHumanoidName: 'Right Ring Proximal', parentMixamo: 'mixamorig:RightHand' },
  { sourceName: 'RightRingMid', mixamoName: 'mixamorig:RightHandRing2', unityHumanoidName: 'Right Ring Intermediate', parentMixamo: 'mixamorig:RightHandRing1' },
  { sourceName: 'RightRingTip', mixamoName: 'mixamorig:RightHandRing3', unityHumanoidName: 'Right Ring Distal', parentMixamo: 'mixamorig:RightHandRing2' },
  { sourceName: 'RightLittleBase', mixamoName: 'mixamorig:RightHandPinky1', unityHumanoidName: 'Right Little Proximal', parentMixamo: 'mixamorig:RightHand' },
  { sourceName: 'RightLittleMid', mixamoName: 'mixamorig:RightHandPinky2', unityHumanoidName: 'Right Little Intermediate', parentMixamo: 'mixamorig:RightHandPinky1' },
  { sourceName: 'RightLittleTip', mixamoName: 'mixamorig:RightHandPinky3', unityHumanoidName: 'Right Little Distal', parentMixamo: 'mixamorig:RightHandPinky2' },

  // Left leg
  { sourceName: 'LeftUpperLeg', mixamoName: 'mixamorig:LeftUpLeg', unityHumanoidName: 'LeftUpperLeg', parentMixamo: 'mixamorig:Hips' },
  { sourceName: 'LeftLowerLeg', mixamoName: 'mixamorig:LeftLeg', unityHumanoidName: 'LeftLowerLeg', parentMixamo: 'mixamorig:LeftUpLeg' },
  { sourceName: 'LeftFoot', mixamoName: 'mixamorig:LeftFoot', unityHumanoidName: 'LeftFoot', parentMixamo: 'mixamorig:LeftLeg' },
  { sourceName: 'LeftBigToeBase', mixamoName: 'mixamorig:LeftToeBase', unityHumanoidName: 'LeftToes', parentMixamo: 'mixamorig:LeftFoot' },

  // Right leg
  { sourceName: 'RightUpperLeg', mixamoName: 'mixamorig:RightUpLeg', unityHumanoidName: 'RightUpperLeg', parentMixamo: 'mixamorig:Hips' },
  { sourceName: 'RightLowerLeg', mixamoName: 'mixamorig:RightLeg', unityHumanoidName: 'RightLowerLeg', parentMixamo: 'mixamorig:RightUpLeg' },
  { sourceName: 'RightFoot', mixamoName: 'mixamorig:RightFoot', unityHumanoidName: 'RightFoot', parentMixamo: 'mixamorig:RightLeg' },
  { sourceName: 'RightBigToeBase', mixamoName: 'mixamorig:RightToeBase', unityHumanoidName: 'RightToes', parentMixamo: 'mixamorig:RightFoot' },
];

export interface RemappedRig {
  bones: RigBone[];
  headBoneIndex: number;
  sourceToTarget: number[]; // maps each raw Face Lab joint index -> canonical 0..50 index
  boneIndexByName: Map<string, number>;
}

/**
 * Collapses Face Lab's 125-joint rig (which includes support/swing/roll/individual toe bones)
 * into a 51-bone Mixamo / Unity Humanoid hierarchy with zero orphan weights.
 */
export function remapToMixamoRig(rawSkin: any): RemappedRig {
  const rawJoints: Array<{ name: string; parent: number; position: Vec3 }> = rawSkin.joints;
  const rawIndexByName = new Map<string, number>();
  rawJoints.forEach((j, idx) => rawIndexByName.set(j.name, idx));

  const targetIndexByMixamo = new Map<string, number>();
  const targetIndexBySource = new Map<string, number>();
  const bones: RigBone[] = [];

  for (const spec of CANONICAL_BONES) {
    const rawIdx = rawIndexByName.get(spec.sourceName);
    const pos: Vec3 = rawIdx !== undefined ? [...rawJoints[rawIdx].position] as Vec3 : [0, 0, 0];
    const parent = spec.parentMixamo !== null ? (targetIndexByMixamo.get(spec.parentMixamo) ?? -1) : -1;
    const targetIdx = bones.length;
    targetIndexByMixamo.set(spec.mixamoName, targetIdx);
    targetIndexBySource.set(spec.sourceName, targetIdx);
    bones.push({
      name: spec.sourceName,
      mixamoName: spec.mixamoName,
      unityHumanoidName: spec.unityHumanoidName,
      parent,
      position: pos,
      rotation: [0, 0, 0, 1],
    });
  }

  // Explicit fold rules for helper/support/toe bones into canonical bones
  const explicitFold = (name: string): string | null => {
    for (const side of ['Left', 'Right']) {
      if (!name.startsWith(side)) continue;
      const rest = name.slice(side.length);
      if (rest === 'Carpus') return `${side}Hand`;
      if (rest === 'Hindfoot') return `${side}Foot`;
      if (rest === 'ArmSupport' || rest === 'ArmSwing' || rest === 'ArmRoll') return `${side}UpperArm`;
      if (rest === 'ElbowSupport' || rest === 'ElbowSwing' || rest === 'ForearmRoll') return `${side}LowerArm`;
      if (rest === 'HipSupport') return `${side}UpperLeg`;
      if (rest === 'KneeSupport') return `${side}LowerLeg`;
      if (rest === 'FootSupport') return `${side}Foot`;
      if (rest.includes('Toe')) return `${side}BigToeBase`;
      if (rest.endsWith('Support')) {
        const base = side + rest.slice(0, -'Support'.length);
        if (targetIndexBySource.has(base)) return base;
      }
    }
    return null;
  };

  // Map every raw joint index to its canonical target bone index
  const sourceToTarget = rawJoints.map((j) => {
    const direct = targetIndexBySource.get(j.name);
    if (direct !== undefined) return direct;
    const folded = explicitFold(j.name);
    if (folded !== null && targetIndexBySource.has(folded)) {
      return targetIndexBySource.get(folded)!;
    }
    // Walk up raw parent chain until hitting a canonical bone
    let cur = j.parent;
    while (cur >= 0) {
      const pName = rawJoints[cur].name;
      const found = targetIndexBySource.get(pName);
      if (found !== undefined) return found;
      const pFold = explicitFold(pName);
      if (pFold !== null && targetIndexBySource.has(pFold)) {
        return targetIndexBySource.get(pFold)!;
      }
      cur = rawJoints[cur].parent;
    }
    return 0; // fallback to Hips
  });

  const boneIndexByName = new Map<string, number>();
  bones.forEach((b, idx) => {
    boneIndexByName.set(b.name, idx);
    boneIndexByName.set(b.mixamoName, idx);
  });

  return {
    bones,
    headBoneIndex: boneIndexByName.get('Head') ?? 4,
    sourceToTarget,
    boneIndexByName,
  };
}

/**
 * Remaps per-vertex Face Lab skin weights onto the canonical <=60 bone rig,
 * merging duplicate folded bones and clamping to at most 4 normalized influences per vertex.
 */
export function remapVertexWeights(
  rawWeights: Array<Array<[number, number]>>,
  sourceToTarget: number[],
): { joints: Uint16Array; weights: Float32Array; maxWeightsObserved: number } {
  const count = rawWeights.length;
  const joints = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  let maxWeightsObserved = 1;

  for (let i = 0; i < count; i++) {
    const merged = new Map<number, number>();
    for (const [srcJoint, w] of rawWeights[i]) {
      if (w <= 1e-6) continue;
      const dst = sourceToTarget[srcJoint] ?? 0;
      merged.set(dst, (merged.get(dst) ?? 0) + w);
    }

    const sorted = [...merged.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    if (sorted.length === 0) sorted.push([0, 1]);

    let sum = 0;
    for (const [, w] of sorted) sum += w;
    if (sum <= 1e-8) sum = 1;

    if (sorted.length > maxWeightsObserved) maxWeightsObserved = sorted.length;

    const base = i * 4;
    for (let k = 0; k < 4; k++) {
      if (k < sorted.length) {
        joints[base + k] = sorted[k][0];
        weights[base + k] = sorted[k][1] / sum;
      } else {
        joints[base + k] = 0;
        weights[base + k] = 0;
      }
    }
  }

  return { joints, weights, maxWeightsObserved };
}

/**
 * Creates rigid 100%-weight skin buffers attached to a single bone (e.g., Head for eyes/hair).
 */
export function createRigidSkinBuffers(
  vertexCount: number,
  boneIndex: number,
): { joints: Uint16Array; weights: Float32Array } {
  const joints = new Uint16Array(vertexCount * 4);
  const weights = new Float32Array(vertexCount * 4);
  for (let i = 0; i < vertexCount; i++) {
    joints[i * 4] = boneIndex;
    weights[i * 4] = 1;
  }
  return { joints, weights };
}

/**
 * Named studio poses for live preview and T-pose export.
 */
export function getPoseDefinition(pose: PosePresetId): Record<string, any> {
  switch (pose) {
    case 'T':
      return { armRaise: 40 };
    case 'A':
      return { armRaise: -14 };
    case 'Wide':
      return { armRaise: -15, hipSpread: 13, knee: 5 };
    case 'Hero':
      return {
        turn: 10,
        headYaw: -8,
        left: { armRaise: -26, elbow: 18, hipSpread: 6, knee: 6 },
        right: { armRaise: -34, elbow: 28, armForward: 8, hipSpread: 4 },
      };
    case 'Relaxed':
    default:
      return { armRaise: -30, elbow: 7, hipSpread: 3 };
  }
}
