import { resolveBodyParams, resolveFaceParams } from '../core/characterBuilder';
import { CHARACTER_PRESETS, getStyleById, STYLE_PRESETS } from '../core/presets';
import type {
  BodyParams,
  BottomStyleId,
  BuiltCharacter,
  CharacterConfig,
  FaceParams,
  FootwearStyleId,
  HairStyleId,
  StyleConfig,
  TopStyleId,
} from '../core/types';

export type InspectorTab = 'presets' | 'face' | 'body' | 'hair' | 'outfit' | 'export';

export interface StudioCallbacks {
  onSelectPreset: (presetId: string) => void;
  onSelectStyle: (styleId: string) => void;
  onChangeFace: (key: keyof FaceParams, value: number) => void;
  onChangeBody: (key: keyof BodyParams, value: number) => void;
  onChangePalette: (key: keyof CharacterConfig['palette'], hex: string) => void;
  onChangeHair: (patch: Partial<CharacterConfig['hair']>) => void;
  onChangeOutfit: (patch: Partial<CharacterConfig['outfit']>) => void;
  onApplyExpression: (expr: 'neutral' | 'smile' | 'blink' | 'surprised') => void;
  onExportGlb: () => void;
  onDownloadCharacterJson: () => void;
  onDownloadStyleJson: () => void;
  onImportCharacterJson: (file: File) => void;
}

interface SliderSpec<K extends string> {
  key: K;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}

const FACE_SECTIONS: Array<{ title: string; sliders: SliderSpec<keyof FaceParams>[] }> = [
  {
    title: 'Eyes & Brows',
    sliders: [
      { key: 'eyeW', label: 'Eye Width', min: 0.28, max: 0.72, step: 0.01 },
      { key: 'eyeH', label: 'Eye Height', min: 0.14, max: 0.52, step: 0.01 },
      { key: 'eyeX', label: 'Eye Spacing', min: 0.44, max: 0.63, step: 0.005 },
      { key: 'slant', label: 'Eye Tilt / Slant', min: -0.18, max: 0.2, step: 0.01 },
      { key: 'irisW', label: 'Iris Size', min: 0.22, max: 0.49, step: 0.01 },
      { key: 'blink', label: 'Blink', min: 0, max: 0.95, step: 0.02 },
      { key: 'lash', label: 'Lash Thickness', min: 0.015, max: 0.075, step: 0.003 },
      { key: 'browY', label: 'Brow Height', min: 0.26, max: 0.6, step: 0.01 },
      { key: 'browTilt', label: 'Brow Tilt', min: -0.14, max: 0.18, step: 0.01 },
    ],
  },
  {
    title: 'Face Shape & Jaw',
    sliders: [
      { key: 'height', label: 'Face Length', min: 0.82, max: 1.28, step: 0.01 },
      { key: 'jaw', label: 'Jaw Sharpness', min: 3.4, max: 6.8, step: 0.1 },
      { key: 'cheek', label: 'Cheek Width', min: -0.04, max: 0.045, step: 0.003 },
      { key: 'cheekSoft', label: 'Cheek Softness', min: 0, max: 0.9, step: 0.05 },
      { key: 'chinRound', label: 'Chin Roundness', min: 0, max: 0.9, step: 0.05 },
      { key: 'profileArc', label: 'Profile Curve', min: 0, max: 0.9, step: 0.05 },
    ],
  },
  {
    title: 'Nose, Mouth & Ears',
    sliders: [
      { key: 'noseAt', label: 'Nose Position', min: 0.2, max: 0.36, step: 0.005 },
      { key: 'nose', label: 'Nose Projection', min: 0.13, max: 0.29, step: 0.005 },
      { key: 'mouthAt', label: 'Mouth Height', min: 0.54, max: 0.72, step: 0.005 },
      { key: 'mouth', label: 'Mouth Width', min: 0.16, max: 0.44, step: 0.01 },
      { key: 'smile', label: 'Smile', min: -0.03, max: 0.08, step: 0.004 },
      { key: 'mouthGap', label: 'Mouth Open', min: 0, max: 0.45, step: 0.02 },
      { key: 'earPoint', label: 'Elf / Pointed Ears', min: 0, max: 1, step: 0.05 },
    ],
  },
];

const BODY_SECTIONS: Array<{ title: string; sliders: SliderSpec<keyof BodyParams>[] }> = [
  {
    title: 'Height & Overall Frame',
    sliders: [
      { key: 'heightCm', label: 'Height', min: 110, max: 200, step: 1, unit: 'cm' },
      { key: 'headSize', label: 'Head Scale', min: 0.78, max: 1.65, step: 0.02 },
      { key: 'frame', label: 'Body Frame', min: 0.72, max: 1.32, step: 0.02 },
      { key: 'neck', label: 'Neck Length', min: 0.7, max: 1.35, step: 0.02 },
    ],
  },
  {
    title: 'Torso & Silhouette',
    sliders: [
      { key: 'torso', label: 'Torso Length', min: 0.78, max: 1.28, step: 0.02 },
      { key: 'shoulder', label: 'Shoulder Width', min: 0.78, max: 1.35, step: 0.02 },
      { key: 'rib', label: 'Rib Cage', min: 0.78, max: 1.3, step: 0.02 },
      { key: 'breast', label: 'Chest / Bust', min: 0, max: 2.4, step: 0.05 },
      { key: 'waist', label: 'Waist', min: 0.7, max: 1.35, step: 0.02 },
      { key: 'pelvis', label: 'Hip / Pelvis Width', min: 0.75, max: 1.38, step: 0.02 },
      { key: 'glutes', label: 'Glutes', min: 0.3, max: 2.0, step: 0.05 },
    ],
  },
  {
    title: 'Limbs',
    sliders: [
      { key: 'arm', label: 'Arm Length', min: 0.78, max: 1.25, step: 0.02 },
      { key: 'armWidth', label: 'Arm Thickness', min: 0.72, max: 1.38, step: 0.02 },
      { key: 'leg', label: 'Leg Length', min: 0.72, max: 1.3, step: 0.02 },
      { key: 'legWidth', label: 'Leg Thickness', min: 0.74, max: 1.35, step: 0.02 },
      { key: 'thighWidth', label: 'Thigh Thickness', min: 0.72, max: 1.4, step: 0.02 },
      { key: 'hand', label: 'Hand Scale', min: 0.75, max: 1.3, step: 0.02 },
      { key: 'foot', label: 'Foot Scale', min: 0.75, max: 1.3, step: 0.02 },
    ],
  },
];

const HAIR_STYLES: Array<{ id: HairStyleId; label: string }> = [
  { id: 'layered-bob', label: 'Layered Bob (Clips)' },
  { id: 'long-straight', label: 'Long Hime' },
  { id: 'bob', label: 'Curved Bob' },
  { id: 'ponytail', label: 'High Ponytail' },
  { id: 'twintails', label: 'Twin Tails' },
  { id: 'short-layered', label: 'Shonen Layered' },
  { id: 'wolf-cut', label: 'Wolf Cut' },
  { id: 'pixie', label: 'Sleek Pixie' },
  { id: 'none', label: 'No Hair (Base)' },
];

const HAIR_SWATCHES: Array<[string, string]> = [
  ['#6c5d54', '#9c8b80'],
  ['#253356', '#5c7cc2'],
  ['#24262e', '#586278'],
  ['#b85b30', '#ea9b5c'],
  ['#df7b9c', '#ffc2d4'],
  ['#6d5041', '#b58d72'],
  ['#dfa138', '#ffe082'],
  ['#eaeaf2', '#ffffff'],
];

const SKIN_SWATCHES = ['#fdeae0', '#fae0d3', '#f2d3c0', '#c69978', '#b08060', '#8d5f45'];
const IRIS_SWATCHES = ['#8a7d84', '#356ec4', '#c95a34', '#48a892', '#8264bf', '#b58d3c', '#2e3542'];

const TOP_OPTIONS: Array<{ id: TopStyleId; label: string }> = [
  { id: 'blazer', label: 'Tailored Blazer' },
  { id: 'sailor', label: 'Sailor Blouse' },
  { id: 'hoodie', label: 'Casual Hoodie' },
  { id: 'tshirt', label: 'Crewneck Tee' },
  { id: 'tunic', label: 'RPG Tunic' },
  { id: 'basewear', label: 'Basewear Only' },
];

const BOTTOM_OPTIONS: Array<{ id: BottomStyleId; label: string }> = [
  { id: 'skirt', label: 'Pleated Skirt' },
  { id: 'pants', label: 'Fitted Pants' },
  { id: 'shorts', label: 'Sport Shorts' },
  { id: 'basewear', label: 'Basewear Only' },
];

const FOOTWEAR_OPTIONS: Array<{ id: FootwearStyleId; label: string }> = [
  { id: 'loafers', label: 'Loafers + Socks' },
  { id: 'sneakers', label: 'Sneakers' },
  { id: 'boots', label: 'Knee Boots' },
  { id: 'barefoot', label: 'Barefoot' },
];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeSliderRow(
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  unit: string | undefined,
  onInput: (val: number) => void,
): HTMLElement {
  const row = el('div', 'slider-row');
  const meta = el('div', 'slider-meta');
  const labelEl = el('span', 'slider-label', label);
  const fmt = (v: number) =>
    unit ? `${Math.round(v)} ${unit}` : step < 0.01 ? v.toFixed(3) : v.toFixed(2);
  const valEl = el('span', 'slider-value', fmt(value));
  meta.append(labelEl, valEl);

  const input = el('input', 'mise-range');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.addEventListener('input', () => {
    const next = parseFloat(input.value);
    valEl.textContent = fmt(next);
    onInput(next);
  });

  row.append(meta, input);
  return row;
}

function makeColorField(
  label: string,
  value: string,
  onChange: (hex: string) => void,
): HTMLElement {
  const field = el('div', 'color-field');
  const lbl = el('label', undefined, label);
  const inp = el('input');
  inp.type = 'color';
  inp.value = value;
  inp.addEventListener('input', () => onChange(inp.value));
  field.append(lbl, inp);
  return field;
}

export function renderInspectorTab(
  container: HTMLElement,
  tab: InspectorTab,
  character: CharacterConfig,
  built: BuiltCharacter | null,
  activePresetId: string | null,
  cb: StudioCallbacks,
): void {
  container.innerHTML = '';
  const style: StyleConfig = getStyleById(character.styleId);

  if (tab === 'presets') {
    // Base Character Presets
    const charSec = el('section', 'section-block');
    const charHead = el('div', 'section-header');
    charHead.append(el('h2', 'section-title', `Base Character Presets (${CHARACTER_PRESETS.length})`));
    charSec.append(charHead);

    const grid = el('div', 'preset-grid');
    for (const preset of CHARACTER_PRESETS) {
      const btn = el('button', `preset-card${activePresetId === preset.id ? ' active' : ''}`);
      btn.type = 'button';
      btn.id = `preset-${preset.id}`;

      const info = el('div');
      info.append(el('div', 'preset-name', preset.name));
      info.append(el('div', 'preset-tagline', preset.tagline));

      const swatches = el('div', 'swatch-row');
      for (const hex of preset.swatchColors) {
        const dot = el('span', 'swatch-dot');
        dot.style.background = hex;
        swatches.append(dot);
      }
      btn.append(info, swatches);
      btn.addEventListener('click', () => cb.onSelectPreset(preset.id));
      grid.append(btn);
    }
    charSec.append(grid);
    container.append(charSec);

    // Reusable Style Presets (style.json)
    const styleSec = el('section', 'section-block');
    const styleHead = el('div', 'section-header');
    styleHead.append(el('h2', 'section-title', 'Art Style Base (style.json)'));
    styleSec.append(styleHead);

    const styleGrid = el('div', 'option-grid');
    for (const st of STYLE_PRESETS) {
      const btn = el('button', `option-chip${character.styleId === st.id ? ' active' : ''}`, st.name);
      btn.type = 'button';
      btn.title = st.description;
      btn.addEventListener('click', () => cb.onSelectStyle(st.id));
      styleGrid.append(btn);
    }
    styleSec.append(styleGrid);
    container.append(styleSec);
    return;
  }

  if (tab === 'face') {
    const resolved = resolveFaceParams(style, character);

    // Quick expressions
    const exprSec = el('section', 'section-block');
    exprSec.append(el('div', 'section-header'));
    exprSec.firstElementChild!.append(el('h2', 'section-title', 'Quick Expressions'));
    const exprRow = el('div', 'quick-expr-row');
    const exprs: Array<{ id: 'neutral' | 'smile' | 'blink' | 'surprised'; label: string }> = [
      { id: 'neutral', label: 'Neutral' },
      { id: 'smile', label: 'Smile' },
      { id: 'blink', label: 'Blink' },
      { id: 'surprised', label: 'Surprised' },
    ];
    for (const ex of exprs) {
      const b = el('button', 'quick-expr-btn', ex.label);
      b.type = 'button';
      b.addEventListener('click', () => cb.onApplyExpression(ex.id));
      exprRow.append(b);
    }
    exprSec.append(exprRow);

    // Skin / Eye / Liner / Lip Palette
    const palGrid = el('div', 'color-grid');
    palGrid.append(
      makeColorField('Skin', character.palette.skin, (h) => cb.onChangePalette('skin', h)),
      makeColorField('Iris', character.palette.iris, (h) => cb.onChangePalette('iris', h)),
      makeColorField('Liner', character.palette.liner, (h) => cb.onChangePalette('liner', h)),
      makeColorField('Lip', character.palette.lip, (h) => cb.onChangePalette('lip', h)),
    );
    exprSec.append(palGrid);

    const skinSwatches = el('div', 'quick-swatches');
    for (const hex of SKIN_SWATCHES) {
      const s = el('button', 'quick-swatch');
      s.type = 'button';
      s.title = `Skin ${hex}`;
      s.style.background = hex;
      s.addEventListener('click', () => cb.onChangePalette('skin', hex));
      skinSwatches.append(s);
    }
    for (const hex of IRIS_SWATCHES) {
      const s = el('button', 'quick-swatch');
      s.type = 'button';
      s.title = `Iris ${hex}`;
      s.style.background = hex;
      s.addEventListener('click', () => cb.onChangePalette('iris', hex));
      skinSwatches.append(s);
    }
    exprSec.append(skinSwatches);
    container.append(exprSec);

    for (const sec of FACE_SECTIONS) {
      const block = el('section', 'section-block');
      const head = el('div', 'section-header');
      head.append(el('h2', 'section-title', sec.title));
      block.append(head);
      for (const sl of sec.sliders) {
        block.append(
          makeSliderRow(sl.label, resolved[sl.key], sl.min, sl.max, sl.step, sl.unit, (v) =>
            cb.onChangeFace(sl.key, v),
          ),
        );
      }
      container.append(block);
    }
    return;
  }

  if (tab === 'body') {
    const resolved = resolveBodyParams(style, character);
    for (const sec of BODY_SECTIONS) {
      const block = el('section', 'section-block');
      const head = el('div', 'section-header');
      head.append(el('h2', 'section-title', sec.title));
      block.append(head);
      for (const sl of sec.sliders) {
        block.append(
          makeSliderRow(sl.label, resolved[sl.key], sl.min, sl.max, sl.step, sl.unit, (v) =>
            cb.onChangeBody(sl.key, v),
          ),
        );
      }
      container.append(block);
    }
    return;
  }

  if (tab === 'hair') {
    const styleSec = el('section', 'section-block');
    const head = el('div', 'section-header');
    head.append(el('h2', 'section-title', `Hairstyle (${HAIR_STYLES.length} Styles)`));
    styleSec.append(head);

    const grid = el('div', 'option-grid');
    for (const hs of HAIR_STYLES) {
      const btn = el(
        'button',
        `option-chip${character.hair.style === hs.id ? ' active' : ''}`,
        hs.label,
      );
      btn.type = 'button';
      btn.id = `hair-${hs.id}`;
      btn.addEventListener('click', () => cb.onChangeHair({ style: hs.id }));
      grid.append(btn);
    }
    styleSec.append(grid);
    container.append(styleSec);

    const shapeSec = el('section', 'section-block');
    const sHead = el('div', 'section-header');
    sHead.append(el('h2', 'section-title', 'Shape & Volume'));
    shapeSec.append(sHead);
    shapeSec.append(
      makeSliderRow('Length', character.hair.length, 0.55, 1.55, 0.05, undefined, (v) =>
        cb.onChangeHair({ length: v }),
      ),
      makeSliderRow('Volume / Chunkiness', character.hair.volume, 0.65, 1.45, 0.05, undefined, (v) =>
        cb.onChangeHair({ volume: v }),
      ),
      makeSliderRow('Bang Length', character.hair.bangLength, 0.55, 1.35, 0.05, undefined, (v) =>
        cb.onChangeHair({ bangLength: v }),
      ),
    );
    container.append(shapeSec);

    const colSec = el('section', 'section-block');
    const cHead = el('div', 'section-header');
    cHead.append(el('h2', 'section-title', 'Hair Colors'));
    colSec.append(cHead);

    const cGrid = el('div', 'color-grid');
    cGrid.append(
      makeColorField('Primary', character.hair.primaryColor, (h) =>
        cb.onChangeHair({ primaryColor: h }),
      ),
      makeColorField('Highlight', character.hair.highlightColor, (h) =>
        cb.onChangeHair({ highlightColor: h }),
      ),
    );
    colSec.append(cGrid);

    const swatches = el('div', 'quick-swatches');
    for (const [pri, hi] of HAIR_SWATCHES) {
      const sw = el('button', 'quick-swatch');
      sw.type = 'button';
      sw.style.background = `linear-gradient(135deg, ${pri} 55%, ${hi} 100%)`;
      sw.title = `${pri} / ${hi}`;
      sw.addEventListener('click', () => cb.onChangeHair({ primaryColor: pri, highlightColor: hi }));
      swatches.append(sw);
    }
    colSec.append(swatches);
    container.append(colSec);
    return;
  }

  if (tab === 'outfit') {
    const addOptionSection = <T extends string>(
      title: string,
      options: Array<{ id: T; label: string }>,
      current: T,
      onPick: (id: T) => void,
    ) => {
      const sec = el('section', 'section-block');
      const h = el('div', 'section-header');
      h.append(el('h2', 'section-title', title));
      sec.append(h);
      const grid = el('div', 'option-grid');
      for (const opt of options) {
        const b = el('button', `option-chip${current === opt.id ? ' active' : ''}`, opt.label);
        b.type = 'button';
        b.addEventListener('click', () => onPick(opt.id));
        grid.append(b);
      }
      sec.append(grid);
      container.append(sec);
    };

    addOptionSection('Top', TOP_OPTIONS, character.outfit.top, (top) => cb.onChangeOutfit({ top }));
    addOptionSection('Bottom', BOTTOM_OPTIONS, character.outfit.bottom, (bottom) =>
      cb.onChangeOutfit({ bottom }),
    );
    addOptionSection('Footwear', FOOTWEAR_OPTIONS, character.outfit.footwear, (footwear) =>
      cb.onChangeOutfit({ footwear }),
    );

    const colSec = el('section', 'section-block');
    const cHead = el('div', 'section-header');
    cHead.append(el('h2', 'section-title', 'Outfit Colors & Optimization'));
    colSec.append(cHead);

    const cGrid = el('div', 'color-grid');
    cGrid.append(
      makeColorField('Top', character.outfit.topColor, (h) => cb.onChangeOutfit({ topColor: h })),
      makeColorField('Accent', character.outfit.topAccentColor, (h) =>
        cb.onChangeOutfit({ topAccentColor: h }),
      ),
      makeColorField('Bottom', character.outfit.bottomColor, (h) =>
        cb.onChangeOutfit({ bottomColor: h }),
      ),
      makeColorField('Shoes', character.outfit.footwearColor, (h) =>
        cb.onChangeOutfit({ footwearColor: h }),
      ),
    );
    colSec.append(cGrid);

    const cullRow = el('div', 'toggle-row');
    const cullLbl = el('label', undefined, 'Cull Hidden Body Skin');
    cullLbl.htmlFor = 'toggle-cull-skin';
    const cullChk = el('input');
    cullChk.type = 'checkbox';
    cullChk.id = 'toggle-cull-skin';
    cullChk.checked = character.outfit.cullHiddenSkin;
    cullChk.addEventListener('change', () =>
      cb.onChangeOutfit({ cullHiddenSkin: cullChk.checked }),
    );
    cullRow.append(cullLbl, cullChk);
    colSec.append(cullRow);
    container.append(colSec);
    return;
  }

  // Export & Live Budget tab
  const budgetSec = el('section', 'section-block');
  const bHead = el('div', 'section-header');
  bHead.append(el('h2', 'section-title', 'Unity / Mixamo Hard Limits'));
  budgetSec.append(bHead);

  if (built) {
    const list = el('div', 'budget-list');
    for (const chk of built.budget.checks) {
      const row = el('div', 'budget-row');
      const top = el('div', 'budget-row-top');
      top.append(
        el('span', 'slider-label', chk.label),
        el('span', 'slider-value', `${chk.current.toLocaleString()} / ${chk.limit.toLocaleString()} ${chk.unit}`),
      );
      const bar = el('div', 'budget-bar');
      const fill = el('div', `budget-fill${chk.ok ? '' : ' over'}`);
      const pct = Math.min(100, Math.round((chk.current / chk.limit) * 100));
      fill.style.width = `${pct}%`;
      bar.append(fill);
      row.append(top, bar);
      list.append(row);
    }

    const breakdown = el('div', 'budget-row');
    breakdown.append(
      el(
        'div',
        'slider-value',
        `Head+Eyes: ${built.budget.headTriangles.toLocaleString()} · Hair: ${built.budget.hairTriangles.toLocaleString()} · Body+Outfit: ${built.budget.bodyAndOutfitTriangles.toLocaleString()} · Est. GLB: ~${built.budget.estimatedGlbKb} KB`,
      ),
    );
    list.append(breakdown);
    budgetSec.append(list);
  }
  container.append(budgetSec);

  const expSec = el('section', 'section-block');
  const eHead = el('div', 'section-header');
  eHead.append(el('h2', 'section-title', 'Export & Save Files'));
  expSec.append(eHead);

  const actions = el('div', 'export-actions');
  const glbBtn = el('button', 'btn-primary', 'Export Unity / Mixamo Rigged .GLB (T-Pose)');
  glbBtn.type = 'button';
  glbBtn.id = 'panel-export-glb';
  glbBtn.addEventListener('click', () => cb.onExportGlb());
  actions.append(glbBtn);

  const split = el('div', 'export-split');
  const charBtn = el('button', 'btn-secondary', 'Save character.json');
  charBtn.type = 'button';
  charBtn.addEventListener('click', () => cb.onDownloadCharacterJson());

  const styleBtn = el('button', 'btn-secondary', 'Save style.json');
  styleBtn.type = 'button';
  styleBtn.addEventListener('click', () => cb.onDownloadStyleJson());
  split.append(charBtn, styleBtn);
  actions.append(split);

  const importLabel = el('label', 'btn-secondary', 'Load character.json');
  importLabel.style.textAlign = 'center';
  importLabel.style.display = 'block';
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.style.display = 'none';
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) cb.onImportCharacterJson(file);
  });
  importLabel.append(fileInput);
  actions.append(importLabel);

  expSec.append(actions);
  container.append(expSec);
}
