# 5. The refined 3D look

**Learned from:** G3N and Tetra3D (scene graphs, glTF, baked light), Kaiju (layered particle systems, live shaders), and the three.js recipe in [3d-front-end.md](../3d-front-end.md).

Esaiae's direction (13 December): natural and balanced, with best-practice lighting and theme changes; not over-bright, and a look of its own, not Gnogolf's. Esaiae chose this 3D look over an earlier darker, candlelit 2D style. The full direction is in [art-bible.md](../art-bible.md).

## Recipe in three.js

1. **Models:** low-poly gnomes, knocks, barrels and pillars made in Blender, exported as glTF. A gnome is one parent node holding body, face, cap and lantern, so each part can animate on its own.
2. **Light:** physically based materials (`MeshStandardMaterial`), one key light per theme (a daylight shaft or lanterns) with soft shadows, a sky or bounce fill (`HemisphereLight`), and a faint rim so gnomes stand off the floor.
3. **Baked soft shadows:** bake ambient occlusion into the floor and walls (Tetra3D's vertex-colour baking is the idea), so corners feel grounded without costly real-time shadows.
4. **Colour:** natural base colours (earth, stone, moss, timber); saturation kept for the player's cap, fuses, flames, the warning glow and items. The danger colour is never used for scenery.
5. **Glow:** a bloom pass only on lanterns, sparks and answers, so bright things feel hot.
6. **Finish:** anti-aliasing, AgX or ACES filmic tone mapping with exposure set per theme, and a small per-theme grade. Never neon, never grim.
7. **Camera:** a fixed three-quarter angle so the 13 by 11 board reads at a glance, with a soft push-in on big chains that settles back to the preset. No turning.
8. **Themes:** one data object per zone (palette, accent, key light, fill, exposure, grade, fog, ambience, weather, sound), swapped at load, never touching the rules.

## Keep it light

- Instance repeated meshes (pillars, barrels, floor tiles).
- Keep textures small; let colour and light do the work.
- Target a smooth 60 frames a second on a mid laptop.
