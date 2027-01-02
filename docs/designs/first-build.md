# Design: Mise Character Studio, first build

Date: 2026-12-29
Repo: unknownuser12399/MiseCharacterStudio
Status: APPROVED (direction approved by the author; the detail below has not had an independent review)
Supersedes: the earlier version of this file, which was built around casts and crowds

## Goal
**One good-looking, lightweight anime character, made in the browser and walking in Unity without Blender.**

Mise is a free, open source, browser-based studio for making anime-style 3D characters for Unity. Its first user is its author, who will use the characters in their own game.

## Why not VRoid Studio
- The author does not like its style.
- Its characters are too heavy, even one at a time. This is the author's experience and will be measured (see Success Criteria).
- Getting a character into Unity takes Blender and a whole workflow.

## Principles
1. **One great character first.** Work is in scope if it makes a single character better to create, look at or import. Crowds and mass production come much later.
2. **Light by design.** Triangles are spent generously on looks. Weight is saved on materials, bones, textures and file size, which add cost without always adding quality. Every character has hard limits, shown while editing. Export is blocked over a limit, and the message names the limit and the part responsible.
3. **Detail goes where people look.** The face and hair get smooth curves and real shape. Drawn textures and toon shading carry the anime look.
4. **Your own style.** The user sets up a base style, then makes characters with it.
5. **No Blender for users.** Blender is only used to make the parts that ship with Mise.
6. **Unity first, no VRM.** Export is standard glTF plus a small Unity package. Other engines come later.

## Scope
**In:** one base body and skeleton; one new anime head; style controls; face, eye and hair controls; a small set of hairstyles; one outfit; colours; a blink; save and load; export with optional LODs; one skeleton that works with Unity Humanoid and Mixamo; Unity import.

**Later:** male and female shapes if the first body cannot cover both, more outfits, sharing styles, AI-assisted clothing.

**Much later:** crowd view, batch creation, crowd performance tests, restyling many characters at once.

## Starting limits for one character
The triangle range was set by the author and matches a main character in a big single-player action RPG. The other values are starting points, to be adjusted once the first full character exists.

| Limit | Value |
|---|---|
| Triangles, total | 150,000 at most, usually 80,000 or more |
| of which head, face and eyes | about 30,000 |
| of which hair | about 40,000 |
| of which body and outfit | about 80,000 |
| Materials | 2 |
| Bones | 60 |
| Bones affecting one point | 4 |
| Face shapes | blink, plus a few simple expressions if they fit |
| Textures | one 1024 x 1024 atlas |

Body surface hidden under clothes is removed on export. Outlines are drawn by the shader and are not counted here, but their cost is noted when testing in Unity.

## LODs (simpler versions for distance)
- Export offers LODs as an option. Starting levels, as a share of the full character: LOD0 100%, LOD1 50%, LOD2 20%, LOD3 5%. The user can change the levels.
- Parts that Mise generates, such as the head and hair, are rebuilt at lower detail. Other parts, such as the body and outfit, go through a mesh simplifier that keeps bone weights.
- All levels share one skeleton and one set of materials. Lower levels may drop the blink and small hair strands.
- The Unity package sets up the LOD Group.

## Rigs
Two targets: **Unity Humanoid** and the **Mixamo human rig**.
- Mise uses one skeleton that follows Mixamo's bone names and hierarchy, in a T-pose. Unity Humanoid can then be mapped onto the same bones, so users do not have to pick a rig.
- The base body's bones are renamed and rearranged to match. Any extra bones (eyes, arm twist) are added as children, so they do not break either target.
- To be tested early: a Mixamo animation plays through Unity Humanoid, and the same animation plays directly on the Mise skeleton without retargeting. Direct playback may need Mixamo's body proportions, so custom proportions could cause foot sliding there.
- Mixamo works with FBX files, while Mise exports glTF. Whether Mise also needs FBX export is an open question.

## Base body and anime head (updated 2027-01-02)
- **Engine & base geometry:** Adapted from [Anime Character AI Guide](https://github.com/toyxyz/Anime-Character-AI-Guide) by toyxyz (vendored under `vendor/face-lab/`).
  - **Licensing:** Software and engine code are **MIT**; base meshes, presets, and fitting priors (`prior.json`, `template.json`, `binding.json`) are **CC BY 4.0** (crediting `toyxyz`). See [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
  - **Head & face:** Pure-JS parametric B-spline anime head (Face Lab) supporting eye width/height/spacing/slant, iris size, lashes, brow height/tilt, jaw/cheek/chin shaping, nose/mouth placement, blink, expressions, pointed ears, and full custom skin/iris/liner/lip tinting.
  - **Body & proportions:** Stitched full-body parametric mesh (Wrap) with live proportion sliders (height in cm, head scale, frame, torso, shoulders, bust, waist, pelvis, glutes, limbs) and built-in modest basewear covering bare areas by default.
  - **Skeleton remapping:** Face Lab's 125-joint rig is collapsed into a canonical **51-bone Mixamo / Unity Humanoid** hierarchy (`mixamorig:*`), keeping ≤ 60 bones and ≤ 4 normalized weights per vertex.
- **Hair & outfits:** Procedural sculpted anime hairstyles (9 styles including layered bob with hairpins, hime long, bob, ponytail, twin tails, shonen layered, wolf cut, pixie) anchored to the fitted scalp landmarks, plus modular conforming outfits (tailored blazer with ID badge, sailor blouse, hoodie, crewneck tee, RPG tunic, pleated skirt, pants, shorts, loafers, sneakers, knee boots) that inherit body skin weights and support hidden-skin culling.

## Files
- `style.json`: the base style (`mise-style/v1`). Proportions, face and eye defaults, hair chunkiness, shading colours and outline width.
- `character.json`: one character (`mise-character/v1`). The style it uses, its signed deltas from that style, and its chosen hair, outfit, pose, and colours.
- Both hold a format version and a permanent ID. Differences are stored as signed amounts added to the style's value, and are clamped to the safe range when the model is built.
- `<character-id>-lod<n>.glb`: the exported 2-material rigged glTF 2.0 binary (`Mise_Character` + `Mise_Iris` 256×256 baked PNG texture) with 51 Mixamo/Unity Humanoid bones.

Keeping style and character apart costs little now. It lets the second character reuse the first one's style.

## Browser side
- TypeScript, Vite, and Three.js. The core character assembly library (`src/core/`) has zero UI or DOM dependencies and is tested directly under Vitest.
- The studio UI (`src/studio/`) adapts across desktop and iPad touch layouts with live camera presets, pose previews, skeleton/wireframe overlays, LOD0/LOD1/LOD2 switching, and a real-time hard-limit budget meter.

## Unity side
- A small package turns the export into a ready prefab with a humanoid rig and toon material.
- Re-importing updates the existing objects in place, so scripts on a prefab variant and props attached to bones stay connected.
- Every file is checked before anything is written. If an import fails, the previous version is restored.
- First compare UnityGLTF and glTFast on humanoid setup and on how they are installed. Forum reports say glTFast offers no humanoid option.

## Open Questions
1. Which Unity version and render pipeline does the game use? Needed before the Unity step.
2. Final name. "Mise Character Studio" is close to the existing CharacterStudio.
3. Is FBX export needed, for example to upload a Mise character to Mixamo? Settled by the rig test.
4. The repo description mentions Unity and Godot, while this plan covers Unity first.

## Success Criteria
By 2027-01-31 (proposed date):
1. The author looks at a close-up of the character and says they would put it in their game.
2. The character is made in the browser, exported, and walking in the author's Unity project in under two minutes, without Blender.
3. It stays inside every limit above.
4. Next to one VRoid export, it has fewer materials and bones, a smaller file, and a lower frame time in the same Unity scene. Triangle counts are reported too, but Mise may have more. Both sets of numbers are published in this repo.
5. A Mixamo animation plays correctly on it, both through Unity Humanoid and directly on its own skeleton.
6. It exports with LODs, and Unity switches between them without visible breaks in the mesh or animation.
7. After an edit and re-import, a test script and a prop in its hand still work.

## Next Steps
1. **Anime head.** Build it, render it, and get the author's approval.
2. **Clean the body.** Underwear, weights and the Mixamo-style skeleton, then join the new head to it. Test one Mixamo animation in Unity straight away, before anything else depends on the skeleton.
3. **Browser studio.** Show the character with face, eye, style and colour controls. Save and load.
4. **Hair and outfit.** A few simple hairstyles and one outfit that fit across the slider ranges.
5. **Unity.** Export with LODs, import, walk, edit and re-import.
6. **Measure.** Compare with one VRoid export and adjust the limits.
