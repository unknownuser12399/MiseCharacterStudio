# Third-Party Notices

Mise Character Studio incorporates software and base data from third-party open-source projects.

## Anime Character AI Guide (Face Lab & Wrap)

- **Source:** [Anime Character AI Guide](https://github.com/toyxyz/Anime-Character-AI-Guide) by toyxyz
- **Location:** `vendor/face-lab/`
- **Code License:** [MIT License](vendor/face-lab/LICENSE) — covers the Face Lab engine, Wrap solver, body fitter, rig binder, and export code.
- **Assets & Data License:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) — covers `prior.json`, `library.json`, `seamRatios.json`, `template.json`, `binding.json`, and base mesh geometry/presets embedded in the engine.
- **Changes made by Mise Character Studio:**
  - Vendored the minimal runtime files (`engine/` and `wrap/`) without modifying upstream geometry algorithms.
  - Built a TypeScript studio adapter (`src/core/`), Mixamo / Unity Humanoid ≤60-bone skeleton remapper, procedural hairstyles, conforming outfits with built-in basewear, style/character preset layering, and a Three.js interactive browser studio on top of the engine.
- **Attribution for exported models:** Characters exported with the vendored Face Lab base head and body geometry incorporate CC BY 4.0 material and should include attribution to [Anime Character AI Guide](https://github.com/toyxyz/Anime-Character-AI-Guide) by toyxyz ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). See `vendor/face-lab/LICENSING.md` for full details.
