# Art bible

Esaiae's direction (13 December): bright in the sense of best practice, not over-bright. Redknock should feel like a natural place, with theme changes. This page replaces the earlier "bright and rich" note in the first 3D study.

## Decision: natural 3D, not dark 2D

An early research note proposed a dark, candlelit 2D vector look. Esaiae chose a natural, balanced 3D look with themes instead; where the two differ, this page rules.

## The look in one line

A believable underground world, lit the way real light behaves, where the board is always easy to read and the mood changes with each zone.

## Light

- **Physically based materials:** each surface has a base colour, roughness and metalness. Stone is rough, wet rock is a little glossy, ore and lantern brass catch light.
- **One key light per scene:** a shaft of daylight from above in the upper zones, lanterns deeper down. Soft shadows from it.
- **Fill from the world:** a soft sky or bounce light so shadows have colour and never go black.
- **Tone mapping:** AgX or ACES filmic, with exposure set per theme. Highlights roll off gently instead of clipping to white.
- **Colour grade:** a small per-theme grade (warmth, contrast, saturation). Subtle, never neon.
- **Bloom:** only on things that really emit light: lanterns, fuses, flames, glowing ore.

## Palette rules

- Natural base colours: earth browns, stone greys with a warm or cool lean, moss greens, timber.
- Saturation is kept for what matters in play: the player's lantern flame, charge spark and light pool, the red band on charges, flames, the warning glow, kit.
- The danger colour (warm orange to red) is never used for scenery, so it always means danger.
- Each theme brings its own accent (for example teal crystal, amber lanterns, frost blue) on top of the shared base.

## Readability rules

- Clarity first: every effect must help the player read the board, or it goes. Nothing is flat, and nothing is noise.
- One fixed three-quarter camera; the whole board is in view. The one exception is a camera moment: a small push-in of at most 7% of the distance, about a second long, only on the biggest beats (a chain of four or more, the player knocked silly, the cave-in starting, the end). Shake on a knock stays small: a couple of pixels for an ordinary knock, under ten for the biggest. Neither ever turns the camera or loses the player's own gnome, and both are off with "Reduce flashes and shake" or the system's reduced-motion setting.
- A flat play area; height and big props only outside the ring wall.
- The player's gnome is marked by its lantern flame, the light pool from that lantern on the floor and charge spark in the player colour, a small still marker above its head, and by its silhouette. Coats and headwear stay in the natural palette, so headwear is free to vary.
- Each crew has one mark, a ground ring in its own shape (round, square, triangle, broken); nothing is added on the gnome itself (no crest, no rim glow), and nothing ever covers a face.
- Breakable rock and pillars part by shape and value: round, light, cracked boulders break; square, darker cut-stone pillars never do.
- Tiles in a blast's reach glow softly, brighter as the fuse runs down.
- Three item kinds at most, each with its own shape and colour.
- Comfort toggles: screen shake, flashes, brightness; quality presets.

## Themes

A theme is one data object. Changing it changes the mood and never the rules. Each theme sets:

| Field | Meaning |
|---|---|
| `palette` | base colours for floor, walls, pillars, barrels, props |
| `accent` | the theme's own highlight colour |
| `keyLight` | type (daylight shaft or lanterns), colour temperature, strength, angle |
| `fill` | sky or bounce colour and strength |
| `exposure` and `toneMap` | AgX or ACES, and exposure |
| `grade` | warmth, contrast, saturation |
| `fog` | colour and density |
| `ambience` | dust, drips, sparks, moths or bats; their amount |
| `weather` | none, falling grit, dripping water, snow through a shaft |
| `sound` | ambient loop and reverb size |

Starting set of zones (names are working names):

1. **Mossy Upper Workings:** daylight through cracks, green moss, warm timber, morning light.
2. **Lantern Galleries:** the main mine, amber lanterns, warm stone, the default theme.
3. **Crystal Hollow:** cool teal light from crystals, darker but clear, glints on every edge.
4. **Frost Shaft:** pale blue daylight and a little snow falling from the surface.
5. **Ember Deep:** low red-orange glow from below, used sparingly so it doesn't fight the danger colour.

Times of day (for zones open to the sky) and seasons can be extra theme variants: same fields, different values.

## Characters

- **Gnomes:** each moves in their own way (a bouncy, a heavy, a quick or a swaggering gait, a fidget when standing, a hop, nod, flinch or jolt when something happens to them), so four on the board never read as one gnome copied. Short and round, headwear chosen per gnome (the pointed cap is the guild's classic, worn by three of the starting nine; see [character-bible.md](character-bible.md)), headwear and beard that bob with motion, a big expressive face (eyes, brows, mouth) for smiles, giggles, surprise and fear. Squash and stretch on every step and stop.
- **Dustlings (wanderers):** a different body plan so they read as creatures at a glance, softer and dimmer than the player.
- **Scale:** a gnome fills about 70% of a tile's width, so lanes stay visible around it.

## Effects

- Fuse sparks, a short swell before the blast, then flames along the rays, smoke that settles, a small shake (with an off switch).
- Barrels break into a few chunks that fade, not dozens.
- Every effect is made in code (geometry, shaders, particles, WebAudio). No borrowed assets.

## The red-band knock charge and kit (13 Dec)

- **Charge:** three kraft-paper sticks bound by two red bands and a knot; a short twisted fuse with an ember that sputters sparks in the owner's lantern colour. The glow pulses faster in the last 20 ticks.
- **Knock:** a rock-dust shockwave that runs along the grid lines: a ring of pale dust, small grit, a short warm flash at the centre. No fireball mushroom, no skulls.
- **Knocked silly:** cap or helmet knocked askew, eyes swirling, little stars of grit, soot on the face; never injury.
- **Kit:** powder satchel (leather bag with a brass buckle), powder horn (curved horn with a brass cap and strap), iron-toe boots (dark leather with riveted iron toes). Each breaks out of a store barrel with a puff of sawdust and a soft chime; the gnome then wears it.
- **Dreaming geode:** a rough rock shell split open on violet crystals whose glint shows the item it is dreaming of, changing on a steady beat. Rare dreams: a fizzcap brew jar (green fizz, red mushroom cap), a foaming wooden ale mug, a little upside-down bat.
- Renders: [concepts/characters/](concepts/characters/README.md).
