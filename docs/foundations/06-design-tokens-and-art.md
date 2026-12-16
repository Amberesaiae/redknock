# 6. Design tokens and the art pipeline

How the look is defined as data, and how models get from Blender into the game. The look rules themselves (natural palette, danger colour, lantern as player colour, themes) are in [../art-bible.md](../art-bible.md) and [../character-bible.md](../character-bible.md); this page makes them into files and steps.

## 6.1 Design tokens

All colours, sizes and timings the client draws with live in one file, `client/design/tokens.json`, with the five themes listed in zone order under `zoneThemes` (the rules pick the zone from the day's seed; the look follows). `scripts/check-tokens.mjs` checks it in `check.sh`: every field present, UI text at 4.5:1 or better, and no theme colour within delta E 20 of the danger colour. Code reads names, never raw values, so a theme change is a data change (art bible: "a theme is one data object; changing it never changes the rules").

Game timings (fuse, flame, dizzy, ticks) are **not** tokens. They are rules constants, read from the WebAssembly build at start, so the look can never drift from the rules.

### Shape of the file

```json
{
  "version": 1,
  "core": {
    "danger":   "#D2552B",
    "ore":      "#E3A54C",
    "ui":       { "ink": "#F2EADB", "paper": "#15110D", "muted": "#A99C88" },
    "lantern":  ["#F2C14E", "#6FB3D9", "#8FCF7A", "#C49BE6"]
  },
  "size": {
    "tile": 1.0,
    "gnomeOfTile": 0.7,
    "pillarHeight": 1.1,
    "wallHeight": 1.3
  },
  "motion": {
    "squashOnStop": 0.12,
    "fuseFastPulseLastTicks": 20,
    "shakeAmount": 0.06
  },
  "themes": {
    "lanternGalleries": {
      "palette": { "floor": "#6B5A48", "wall": "#5E5850", "pillar": "#7A7166", "rock": "#8A8378", "barrel": "#8B6A45", "moss": "#6F7D4A" },
      "accent":   "#E0A24A",
      "keyLight": { "kind": "lanterns", "kelvin": 3200, "strength": 2.2, "angleDeg": 55 },
      "fill":     { "color": "#3A332C", "strength": 0.6 },
      "exposure": 1.0, "toneMap": "AgX",
      "grade":    { "warmth": 0.08, "contrast": 1.05, "saturation": 0.92 },
      "fog":      { "color": "#2A241F", "density": 0.035 },
      "ambience": { "dust": 0.4, "drips": 0.1 }
    }
  }
}
```

The other four themes (Mossy Upper Workings, Crystal Hollow, Frost Shaft, Ember Deep) use the same fields. The values above are starting points chosen to fit the art bible's musky, natural palette; they are tuned on screen, and the tuning lands in this file only.

### Token rules

| Rule | Why |
|---|---|
| `core.danger` is used only for flames, fuses in their last 20 ticks and the cave-in tremble | The art bible: danger colour always means danger |
| No theme palette colour may sit within a small distance of `core.danger` (checked by a script, ΔE in CIELAB under 20 fails) | Keeps danger readable in every theme, including Ember Deep |
| `core.lantern[i]` is gnome i's colour: flame, ground ring, charge spark | The player colour is the lantern; the ring's shape, not the colour, is the crew mark |
| Every text colour pair meets 4.5:1 contrast | Readability (WCAG AA) |
| Token names are lower camel case and stable; removing one is a version bump | Code refers to names |

```mermaid
flowchart LR
    T["design/tokens.json"] --> V["scripts/check-tokens<br/>(contrast, danger distance, schema)"]
    T --> C["client: render/scene.js<br/>reads the theme by name"]
    W["rules.wasm"] -->|"constants()"| C
    Z["zone of the day<br/>Split(seed, 3) % 5"] --> C
```

## 6.2 The art pipeline

```mermaid
flowchart TD
    A["tools/blender-gnomes/*.py<br/>(bpy, script-only, versioned)"] --> B["Blender scene<br/>meshes, one rig, shape keys"]
    B --> R["renders for docs<br/>docs/concepts/…"]
    B --> E["export_glb.py<br/>glTF binary, +Y up, metres"]
    E --> X["reduce for the web<br/>(decimate, merge materials)"]
    X --> G["assets/gnomes/&lt;name&gt;.glb"]
    G --> CK["check: size, bones, shape-key names"]
    CK --> L["client: GLTFLoader<br/>render/gnomes.js"]
```

- Models are made **by script only**, from code in `tools/blender-gnomes/`, so they are reproducible and reviewable as diffs. No hand-edited `.blend` files are committed. No outside models, textures, sounds or fonts; everything is ours (repo rule in [../../CLAUDE.md](../../CLAUDE.md)).
- The export is glTF binary with one skin and face shape keys, as today.

### The contract between a model and the client

The client looks things up by these names, so they are fixed:

| Part | Names |
|---|---|
| Bones | `root`, `spine`, `head`, `arm_up.L`, `arm_lo.L`, `hand.L`, `arm_up.R`, `arm_lo.R`, `hand.R`, `foot.L`, `foot.R` |
| Brow shape keys | `angry`, `worried`, `raised`, `low` |
| Mouth shape keys | `smile`, `laugh`, `frown`, `grimace`, `oh`, `smirk` |
| Lantern | a material named `lantern_flame` whose colour the client replaces with `core.lantern[i]` |

A change to any name above is a change to both the exporter and `render/gnomes.js` in the same commit.

### Budgets per gnome

| What | Today (13 Dec) | Target |
|---|---|---|
| File size | 1.1 to 1.5 MB | under 400 KB |
| Triangles | not yet counted | under 8,000 |
| Materials | several flat colours | at most 4 |
| Textures | none | none, or one small atlas |

Reaching the target is the "reduce for the web" step, done before the client loads models.

## 6.3 Sound

All sound is made in code with Web Audio (fuse hiss, knock thud, rock crack, gnome voices as pitched blips), so there are no audio files to license. Volume, mute and a "reduce flashes and shake" toggle are on the title screen.

Every sound is layered and never quite the same twice (`client/src/audio/audio.js`): a knock is a deep thump, a crack on top, a dusty roll and debris rattling after, each with a little random pitch, level and timing; rock crumbles with a crunch and pebbles; a barrel staves in with a wooden thunk, splinters and a ringing hoop; a charge lands with a papery thunk and its fuse catches; only the player's own lit fuse sputters, softly and sparsely until it is nearly out (rivals' fuses are seen, not heard, so the mix stays clear); knocked silly is a hollow bonk and cheeping grit; the cave-in is a rumble that builds from the Deep waking to the last second, with a thud and rubble for each square that fills. Footsteps follow each gnome's feet on screen (as many to a square as its gait takes, as hard as it lands), the player's loudest, a rival's quieter with distance, iron-toed with boots. The big sounds feed a short cave echo made in code. A compressor at the end of the chain and a voice budget (small sounds such as footsteps give way first) keep a chain of knocks loud but never clipped; volume and mute apply to all of it.
