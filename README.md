# Mise Character Studio

A free, open-source, browser-based 3D anime character studio built for **Unity** and **Godot**—no Blender required.

## What's Included

- **Parametric Anime Face & Body Engine (`src/core/`):** Powered by the vendored Face Lab & Wrap runtime from [`toyxyz/Anime-Character-AI-Guide`](https://github.com/toyxyz/Anime-Character-AI-Guide), wrapped in a pure TypeScript library with zero UI dependencies.
- **8 Curated Base Presets & 4 Reusable Art Styles (`style.json` / `character.json`):** Switch between anime archetypes (Classic RPG Heroine, Shonen Lead, Petite, Tall/Cool, Athletic, Cozy Bob, Chibi, and the 5'6" Office Agent reference build) and store per-character signed deltas on top of a shared project style.
- **9 Procedural Hairstyles:** Layered Bob (with hairclips), Long Hime, Curved Bob, High Ponytail, Twin Tails, Shonen Layered, Wolf Cut, Sleek Pixie, and Bare Base—all anchored directly to the fitted head with live Length, Volume, Bang Length, and dual-tone color sliders.
- **Modular Conforming Outfits:** Tailored Blazer (with crisp shirt front, belt & chest ID badge), Sailor Blouse (with bow), Hoodie, Crewneck Tee, RPG Tunic, Pleated Skirt, Fitted Pants, Sport Shorts, Loafers + Socks, Sneakers, Knee Boots, and built-in modest basewear—automatically inheriting body skin weights with optional hidden-skin culling.
- **Unity Humanoid & Mixamo-Ready Export:** Collapses the skeleton to **51 canonical `mixamorig:*` bones** (≤ 60 limit, ≤ 4 normalized weights/vertex), consolidates draw calls into **2 materials** (`Mise_Character` + `Mise_Iris` with a baked 256×256 PNG iris texture), supports **LOD0 / LOD1 / LOD2** previews, and exports rigged T-pose `.glb` files.

## Quick Start

```bash
npm install
npm run dev
```

### Scripts

- `npm run dev` — Start the Vite development server (`--host` enabled for local network/tablet testing).
- `npm test` — Run the Vitest core character builder and GLB export verification suite.
- `npm run build` — Type-check with TypeScript and build the production bundle.

## Design & Attribution

- Design specification: [docs/designs/first-build.md](docs/designs/first-build.md)
- Mise Character Studio code is licensed under the [MIT License](LICENSE).
- Base head/body engine and data in `vendor/face-lab/` are adapted from [Anime Character AI Guide](https://github.com/toyxyz/Anime-Character-AI-Guide) by toyxyz (Code: MIT; base meshes, presets, and priors: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution details.
