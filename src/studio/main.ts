import './styles.css';

import { buildCharacter } from '../core/characterBuilder';
import { getDefaultBodyParams, getDefaultFaceParams } from '../core/faceLabAdapter';
import { exportCharacterGlb } from '../core/glbExporter';
import { CHARACTER_PRESETS, cloneCharacterConfig, getStyleById } from '../core/presets';
import type {
  BodyParams,
  BuiltCharacter,
  CharacterConfig,
  FaceParams,
  LodLevel,
  PosePresetId,
} from '../core/types';
import { renderInspectorTab, type InspectorTab, type StudioCallbacks } from './controls';
import { StudioViewport, type CameraPresetId } from './viewport';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

class MiseStudioApp {
  private viewport: StudioViewport;
  private character: CharacterConfig;
  private activePresetId: string | null = CHARACTER_PRESETS[0].id;
  private activeTab: InspectorTab = 'presets';
  private lodLevel: LodLevel = 0;
  private built: BuiltCharacter | null = null;
  private rebuildTimer: number | null = null;

  private inspectorBody = document.getElementById('inspector-body')!;
  private activeLabel = document.getElementById('active-character-label')!;
  private metricTris = document.getElementById('metric-tris')!;
  private metricBones = document.getElementById('metric-bones')!;
  private metricMats = document.getElementById('metric-mats')!;
  private metricStatus = document.getElementById('metric-status')!;
  private buildStatus = document.getElementById('build-status')!;

  constructor() {
    const host = document.getElementById('viewport-canvas-host')!;
    this.viewport = new StudioViewport(host);
    this.character = cloneCharacterConfig(CHARACTER_PRESETS[0].character);

    this.bindChromeEvents();
    this.syncPoseButtons();
    this.rebuildNow(true);
    this.renderInspector();
  }

  private bindChromeEvents(): void {
    // Tabs
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.tab as InspectorTab;
        if (!next) return;
        this.activeTab = next;
        document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => {
          const isAct = b.dataset.tab === next;
          b.classList.toggle('active', isAct);
          b.setAttribute('aria-selected', String(isAct));
        });
        this.renderInspector();
      });
    });

    // Camera presets
    document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cam = btn.dataset.cam as CameraPresetId;
        this.viewport.setCameraPreset(cam);
        document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => {
          b.classList.toggle('active', b.dataset.cam === cam);
        });
      });
    });

    // Pose presets
    document.querySelectorAll<HTMLButtonElement>('[data-pose]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pose = btn.dataset.pose as PosePresetId;
        this.character.pose = pose;
        this.syncPoseButtons();
        this.scheduleRebuild(10);
      });
    });

    // LOD buttons
    document.querySelectorAll<HTMLButtonElement>('[data-lod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.lodLevel = Number(btn.dataset.lod) as LodLevel;
        document.querySelectorAll<HTMLButtonElement>('[data-lod]').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.lod) === this.lodLevel);
        });
        this.scheduleRebuild(10);
      });
    });

    // Viewport toggles
    const btnTurn = document.getElementById('toggle-turntable')!;
    let turnOn = false;
    btnTurn.addEventListener('click', () => {
      turnOn = !turnOn;
      btnTurn.classList.toggle('active', turnOn);
      this.viewport.setTurntable(turnOn);
    });

    const btnWire = document.getElementById('toggle-wireframe')!;
    let wireOn = false;
    btnWire.addEventListener('click', () => {
      wireOn = !wireOn;
      btnWire.classList.toggle('active', wireOn);
      this.viewport.setWireframe(wireOn);
    });

    const btnRig = document.getElementById('toggle-skeleton')!;
    let rigOn = false;
    btnRig.addEventListener('click', () => {
      rigOn = !rigOn;
      btnRig.classList.toggle('active', rigOn);
      this.viewport.setShowSkeleton(rigOn);
    });

    const btnLight = document.getElementById('toggle-lighting')!;
    btnLight.addEventListener('click', () => {
      const mode = this.viewport.cycleLighting();
      btnLight.textContent = mode[0].toUpperCase() + mode.slice(1);
    });

    // Header GLB Export
    document.getElementById('btn-export-glb')!.addEventListener('click', () => {
      void this.handleExportGlb();
    });
  }

  private syncPoseButtons(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-pose]').forEach((b) => {
      b.classList.toggle('active', b.dataset.pose === this.character.pose);
    });
  }

  private scheduleRebuild(delayMs = 55): void {
    this.buildStatus.textContent = 'Updating…';
    if (this.rebuildTimer !== null) window.clearTimeout(this.rebuildTimer);
    this.rebuildTimer = window.setTimeout(() => {
      this.rebuildTimer = null;
      this.rebuildNow(false);
    }, delayMs);
  }

  private rebuildNow(resetCamera: boolean): void {
    const built = buildCharacter(this.character, {
      lodLevel: this.lodLevel,
      applyPose: true,
    });
    this.built = built;
    this.viewport.setCharacter(built);
    if (resetCamera) {
      this.viewport.setCameraPreset(this.viewport.getCameraPreset());
    }

    const style = getStyleById(this.character.styleId);
    this.activeLabel.textContent = `${this.character.name} · ${style.name}`;
    this.metricTris.textContent = `${built.budget.totalTriangles.toLocaleString()} tris`;
    this.metricBones.textContent = `${built.budget.boneCount} bones`;
    this.metricMats.textContent = `${built.budget.materialCount} mats`;
    this.metricStatus.textContent = built.budget.allWithinLimits ? 'Within limits' : 'Over limit';
    this.metricStatus.className = `metric-chip ${built.budget.allWithinLimits ? 'metric-ok' : 'metric-warn'}`;
    this.buildStatus.textContent = `LOD${this.lodLevel} · ${built.buildTimeMs}ms`;

    if (this.activeTab === 'export') {
      this.renderInspector();
    }
  }

  private async handleExportGlb(): Promise<void> {
    this.buildStatus.textContent = 'Exporting GLB…';
    try {
      // Export clean T-pose character for Unity Humanoid & Mixamo compatibility
      const exportCfg = cloneCharacterConfig(this.character);
      exportCfg.pose = 'T';
      const exportBuilt = buildCharacter(exportCfg, {
        lodLevel: this.lodLevel,
        applyPose: true,
      });

      if (!exportBuilt.budget.allWithinLimits) {
        const failed = exportBuilt.budget.checks.find((c) => !c.ok);
        this.buildStatus.textContent = `Blocked: ${failed?.label ?? 'Budget exceeded'}`;
        return;
      }

      const bytes = await exportCharacterGlb(exportBuilt);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'model/gltf-binary' });
      const slug = this.character.id.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
      downloadBlob(blob, `${slug}-lod${this.lodLevel}.glb`);
      this.buildStatus.textContent = `Exported ${(bytes.byteLength / 1024).toFixed(0)} KB GLB`;
    } catch (err) {
      console.error(err);
      this.buildStatus.textContent = 'Export failed';
    }
  }

  private getCallbacks(): StudioCallbacks {
    return {
      onSelectPreset: (presetId) => {
        const found = CHARACTER_PRESETS.find((p) => p.id === presetId);
        if (!found) return;
        this.activePresetId = presetId;
        this.character = cloneCharacterConfig(found.character);
        this.syncPoseButtons();
        this.rebuildNow(true);
        this.renderInspector();
      },
      onSelectStyle: (styleId) => {
        this.character.styleId = styleId;
        this.character.faceDeltas = {};
        this.character.bodyDeltas = {};
        this.activePresetId = null;
        this.rebuildNow(true);
        this.renderInspector();
      },
      onChangeFace: (key: keyof FaceParams, value: number) => {
        const style = getStyleById(this.character.styleId);
        const baseDefault = style.faceDefaults[key] ?? getDefaultFaceParams()[key];
        this.character.faceDeltas[key] = Number((value - baseDefault).toFixed(4));
        this.scheduleRebuild(65);
      },
      onChangeBody: (key: keyof BodyParams, value: number) => {
        const style = getStyleById(this.character.styleId);
        const baseDefault = style.bodyDefaults[key] ?? getDefaultBodyParams()[key];
        this.character.bodyDeltas[key] = Number((value - baseDefault).toFixed(4));
        this.scheduleRebuild(75);
      },
      onChangePalette: (key, hex) => {
        this.character.palette[key] = hex;
        this.scheduleRebuild(45);
        this.renderInspector();
      },
      onChangeHair: (patch) => {
        this.character.hair = { ...this.character.hair, ...patch };
        this.scheduleRebuild(patch.style ? 15 : 55);
        if (patch.style || patch.primaryColor || patch.highlightColor) {
          this.renderInspector();
        }
      },
      onChangeOutfit: (patch) => {
        this.character.outfit = { ...this.character.outfit, ...patch };
        this.scheduleRebuild(25);
        if (
          patch.top !== undefined ||
          patch.bottom !== undefined ||
          patch.footwear !== undefined ||
          patch.cullHiddenSkin !== undefined
        ) {
          this.renderInspector();
        }
      },
      onApplyExpression: (expr) => {
        const style = getStyleById(this.character.styleId);
        const base = getDefaultFaceParams();
        const setAbs = (k: keyof FaceParams, target: number) => {
          const ref = style.faceDefaults[k] ?? base[k];
          this.character.faceDeltas[k] = Number((target - ref).toFixed(4));
        };
        if (expr === 'neutral') {
          setAbs('blink', 0);
          setAbs('smile', 0.02);
          setAbs('mouthGap', 0);
          setAbs('browTilt', 0.008);
        } else if (expr === 'smile') {
          setAbs('blink', 0.08);
          setAbs('smile', 0.072);
          setAbs('mouthGap', 0.08);
          setAbs('browTilt', 0.04);
        } else if (expr === 'blink') {
          setAbs('blink', 0.92);
          setAbs('smile', 0.045);
          setAbs('mouthGap', 0);
        } else if (expr === 'surprised') {
          setAbs('blink', 0);
          setAbs('smile', 0.01);
          setAbs('mouthGap', 0.36);
          setAbs('browY', 0.48);
        }
        this.rebuildNow(false);
        this.renderInspector();
      },
      onExportGlb: () => {
        void this.handleExportGlb();
      },
      onDownloadCharacterJson: () => {
        const json = JSON.stringify(this.character, null, 2);
        downloadBlob(
          new Blob([json], { type: 'application/json' }),
          `${this.character.id}.character.json`,
        );
      },
      onDownloadStyleJson: () => {
        const style = getStyleById(this.character.styleId);
        const json = JSON.stringify(style, null, 2);
        downloadBlob(new Blob([json], { type: 'application/json' }), `${style.id}.style.json`);
      },
      onImportCharacterJson: (file) => {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result));
            if (parsed?.format === 'mise-character/v1') {
              this.character = parsed;
              this.activePresetId = null;
              this.syncPoseButtons();
              this.rebuildNow(true);
              this.renderInspector();
              this.buildStatus.textContent = `Loaded ${parsed.name ?? 'character'}`;
            } else {
              this.buildStatus.textContent = 'Invalid character.json format';
            }
          } catch {
            this.buildStatus.textContent = 'Could not parse JSON';
          }
        };
        reader.readAsText(file);
      },
    };
  }

  private renderInspector(): void {
    renderInspectorTab(
      this.inspectorBody,
      this.activeTab,
      this.character,
      this.built,
      this.activePresetId,
      this.getCallbacks(),
    );
  }
}

new MiseStudioApp();
