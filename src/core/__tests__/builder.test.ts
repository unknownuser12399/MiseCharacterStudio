import { describe, expect, it } from 'vitest';
import { buildCharacter, CHARACTER_LIMITS } from '../characterBuilder';
import { exportCharacterGlb } from '../glbExporter';
import { CHARACTER_PRESETS, cloneCharacterConfig, STYLE_PRESETS } from '../presets';
import type { HairStyleId, TopStyleId, BottomStyleId, FootwearStyleId } from '../types';

describe('Mise Character Studio core library', () => {
  it('builds all 8 base character presets within every hard limit', () => {
    for (const preset of CHARACTER_PRESETS) {
      const built = buildCharacter(cloneCharacterConfig(preset.character), { lodLevel: 0 });
      expect(built.budget.allWithinLimits, `${preset.name} exceeded limits`).toBe(true);
      expect(built.budget.totalTriangles).toBeGreaterThan(15_000);
      expect(built.budget.totalTriangles).toBeLessThanOrEqual(CHARACTER_LIMITS.maxTotalTriangles);
      expect(built.budget.materialCount).toBeLessThanOrEqual(CHARACTER_LIMITS.maxMaterials);
      expect(built.budget.boneCount).toBe(51);
      expect(built.budget.boneCount).toBeLessThanOrEqual(CHARACTER_LIMITS.maxBones);
      expect(built.budget.maxWeightsPerVertex).toBeLessThanOrEqual(
        CHARACTER_LIMITS.maxWeightsPerVertex,
      );
      expect(built.bones[0].mixamoName).toBe('mixamorig:Hips');
    }
  }, 60_000);

  it('generates every hairstyle cleanly without NaN coordinates', () => {
    const styles: HairStyleId[] = [
      'layered-bob',
      'long-straight',
      'bob',
      'ponytail',
      'twintails',
      'short-layered',
      'wolf-cut',
      'pixie',
      'none',
    ];
    for (const style of styles) {
      const cfg = cloneCharacterConfig(CHARACTER_PRESETS[0].character);
      cfg.hair.style = style;
      const built = buildCharacter(cfg, { lodLevel: 1 });
      const hairPart = built.parts.find((p) => p.category === 'hair');
      if (style === 'none') {
        expect(hairPart).toBeUndefined();
      } else {
        expect(hairPart, `missing hair mesh for ${style}`).toBeDefined();
        expect(hairPart!.indices.length).toBeGreaterThan(300);
        for (let i = 0; i < hairPart!.positions.length; i++) {
          expect(Number.isFinite(hairPart!.positions[i])).toBe(true);
        }
      }
    }
  }, 20_000);

  it('generates all modular tops, bottoms, footwear, and culls hidden skin', () => {
    const tops: TopStyleId[] = ['basewear', 'blazer', 'tshirt', 'sailor', 'hoodie', 'tunic'];
    const bottoms: BottomStyleId[] = ['basewear', 'skirt', 'shorts', 'pants'];
    const shoes: FootwearStyleId[] = ['barefoot', 'sneakers', 'boots', 'loafers'];

    for (let i = 0; i < tops.length; i++) {
      const cfg = cloneCharacterConfig(CHARACTER_PRESETS[0].character);
      cfg.outfit.top = tops[i];
      cfg.outfit.bottom = bottoms[i % bottoms.length];
      cfg.outfit.footwear = shoes[i % shoes.length];
      cfg.outfit.cullHiddenSkin = false;
      const unculled = buildCharacter(cfg, { lodLevel: 1 });

      cfg.outfit.cullHiddenSkin = true;
      const culled = buildCharacter(cfg, { lodLevel: 1 });

      if (tops[i] !== 'basewear') {
        expect(culled.parts[0].indices.length).toBeLessThan(unculled.parts[0].indices.length);
      }
    }
  }, 20_000);

  it('produces monotonically lighter meshes across LOD0 -> LOD1 -> LOD2', () => {
    const cfg = cloneCharacterConfig(CHARACTER_PRESETS[0].character);
    const lod0 = buildCharacter(cfg, { lodLevel: 0 });
    const lod1 = buildCharacter(cfg, { lodLevel: 1 });
    const lod2 = buildCharacter(cfg, { lodLevel: 2 });

    expect(lod1.budget.totalTriangles).toBeLessThan(lod0.budget.totalTriangles);
    expect(lod2.budget.totalTriangles).toBeLessThan(lod1.budget.totalTriangles);
  }, 20_000);

  it('exports a valid 2-material rigged Mixamo/Unity Humanoid GLB', async () => {
    const cfg = cloneCharacterConfig(CHARACTER_PRESETS[0].character);
    cfg.pose = 'T';
    const built = buildCharacter(cfg, { lodLevel: 0, applyPose: true });
    const glb = await exportCharacterGlb(built);

    expect(glb.byteLength).toBeGreaterThan(100_000);
    const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    expect(dv.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
    expect(dv.getUint32(4, true)).toBe(2); // version 2
    expect(dv.getUint32(8, true)).toBe(glb.byteLength);

    const jsonLen = dv.getUint32(12, true);
    const jsonText = new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)).trim();
    const doc = JSON.parse(jsonText);

    expect(doc.materials.length).toBe(2);
    expect(doc.skins.length).toBe(1);
    expect(doc.skins[0].joints.length).toBe(51);
    expect(doc.nodes[doc.skins[0].joints[0]].name).toBe('mixamorig:Hips');
    expect(doc.images.length).toBe(1);
    expect(doc.asset.copyright).toContain('toyxyz');
    expect(STYLE_PRESETS.length).toBe(4);
  }, 20_000);
});
