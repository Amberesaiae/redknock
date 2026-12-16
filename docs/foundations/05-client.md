# 5. The client

The client is static files: an HTML page, plain ES modules, a pinned three.js, and the rules built to WebAssembly. It shows the game and sends runs; it never decides a score (**P-authority**). There is no build step for the JavaScript and no server of ours.

## 5.1 Folders

```
client/
  index.html            importmap for three; the cards; loads src/main.js
  style.css             page styles; colours filled in from the tokens
  design/tokens.json    every colour, size, motion value and the five themes
  src/
    main.js             starts everything; modes and screen flow
    sim/rules.js        loads rules.wasm; the only file that calls into WebAssembly
    sim/snapshot.js     named readers for the snapshot layout
    sim/events.js       compares two snapshots and names what happened
    sim/tape.js         records inputs; encodes with the rules' own encoder; decodes for playback
    loop/loop.js        fixed-tick loop with interpolation
    input/keys.js       keyboard to an input symbol per tick
    render/scene.js     renderer, camera, lights, theme, quality
    render/shapes.js    procedural meshes: rock, barrel, knock charge, kit
    render/board.js     squares, pillars, rocks, barrels, kit, flames, danger glow, cave-in
    render/cast.js      the nine Knockers: colours, voice, mood filter
    render/gnomes.js    glTF gnomes, walk and faces, the lantern
    render/fx.js        sparks, dust, rings, theme weather
    ui/screens.js       cards, HUD, banner, Knocker picker, leaderboard, touch pad
    ui/prefs.js         settings and each day's best on this device
    audio/audio.js      Web Audio; every sound made in code
    chain/settings.js   which chain (ships offline)
    chain/gno.js        queries (qeval, qrender) and Adena submit
  test/                 node:test suites; no dependencies
  vendor/three/         pinned build, LICENSE, VERSION and SHA256SUMS kept
  wasm/                 rules.wasm and wasm_exec.js (built by scripts, not committed)
```

```mermaid
flowchart LR
    keys["input/keys.js"] --> loop["loop/loop.js"]
    loop --> rules["sim/rules.js"]
    rules --> wasm[("rules.wasm<br/>(engine, Go)")]
    loop --> tape["sim/tape.js"]
    rules -->|"snapshot"| render["render/*"]
    loop -->|"alpha"| render
    ui["ui/screens.js"] --> chain["chain/gno.js"]
    tape --> chain
    chain --> adena["Adena"]
    chain --> node["Gno node RPC"]
    render --> three["vendor/three"]
```

Rule for the folders: only `sim/rules.js` touches WebAssembly, only `chain/gno.js` touches the network and the wallet, and nothing in `render/` changes game state. This is the client's version of **P-core**: the renderer reads, the rules decide.

## 5.2 The WebAssembly bridge

The rules are built with the standard Go toolchain: `GOOS=js GOARCH=wasm go build -o client/wasm/rules.wasm ./cmd/wasm`, loaded with the `wasm_exec.js` from the same Go version (`$(go env GOROOT)/lib/wasm/wasm_exec.js`; the [Go wiki](https://go.dev/wiki/WebAssembly) warns they must match). TinyGo would make a much smaller file but is not installed here and lags new Go releases; it stays an option behind the same JavaScript interface. Decision [0004](decisions/0004-standard-go-wasm.md).

`cmd/wasm` registers one object on the page, `RedknockRules`, using `syscall/js`, then calls `window.onRedknockRulesReady()` if the page set it:

| Call | Does |
|---|---|
| `newRun(seed)` | Starts a game, returns nothing |
| `step(input)` | One tick; returns `true` while running |
| `snapshot(int32Array)` | Copies the state for drawing into a shared buffer |
| `score()`, `tick()`, `hash()`, `endReason()` | Numbers |
| `encodeTape(uint8Array, n)` | Tape text for n recorded inputs |
| `replay(seed, tape)` | `{score, ticks, hash, endReason}` or `{error, code}` |
| `daySeed(day)` | The day seed, so the client never re-implements it |
| `version()` | `RulesVersion` |
| `autopilot(r)` | A suggested input for the player, for the demo; changes nothing |
| `layout()` | Snapshot offsets and board constants, so JavaScript never hard-codes them |
| `zone(seed)` | The look of the day (0 to 4), so the theme follows the rules' own choice |
| `caveSquare(n)` | The square cave-in step n fills, for drawing the tremble; −1 past the end |

Each crossing between JavaScript and WebAssembly has a cost, so the loop crosses at most twice a tick: one `step`, one `snapshot` into a buffer allocated once.

### Snapshot layout

`snapshot` fills an `Int32Array` of fixed length. Offsets are constants exported by `cmd/wasm` so the JavaScript never hard-codes them.

| Offset | Length | Content |
|---|---|---|
| 0 | 4 | tick, score, end reason, cave-in index |
| 4 | 143 | cell kind per square |
| 147 | 143 | kit per square (visible only) |
| 290 | 143 | flame ticks left per square |
| 433 | 4 × 8 | per gnome: px, py, dir, flames, dizzy, charges, reach, out/boots bits |
| 465 | 20 × 6 | per charge slot: live, x, y, fuse, owner, slide |
| 585 | 143 | danger per square: ticks until a flame or a cave-in reaches it (chains included), or −1 if safe |

The danger block is the same map the bots read (`dangerMap` in `engine/bots.go`), so the warning glow on the board can never disagree with the rules; JavaScript never works out blast rays itself. It is not part of the state hash. Total length 728.

## 5.3 The loop

```mermaid
flowchart TD
    F["requestAnimationFrame(now)"] --> D["acc += min(now − last, 250 ms)"]
    D --> Q{"acc ≥ 50 ms<br/>and run not done?"}
    Q -- yes --> I["sym = keys.symbolForTick()"]
    I --> S["rules.step(sym); tape.push(sym)"]
    S --> P["prev ← cur; cur ← snapshot"]
    P --> A["acc −= 50 ms"]
    A --> Q
    Q -- no --> R["alpha = acc / 50 ms<br/>draw lerp(prev, cur, alpha)"]
    R --> F
```

- Fixed step of 50 ms (`TPS` 20), drawn at the screen's rate with interpolation between the last two snapshots. This is the standard fixed-timestep pattern: the rules never see a variable time step.
- The 250 ms cap stops a "spiral of death" after a tab was hidden: the game slows rather than racing to catch up. Pausing (tab hidden, menu open) stops ticking entirely; the tape is unaffected because it records ticks, not time.
- A ghost replay runs the same loop with the stored tape as the input source.

## 5.4 The input pipeline

```mermaid
flowchart LR
    KD["keydown / keyup, touch pad"] --> H["held directions per source,<br/>newest pressed first"]
    KD --> PB["place or direction pressed?<br/>(latched until the next tick)"]
    H --> SYM["symbolForTick():<br/>dir = latched press, else newest held or 0<br/>place = latch; clear latches"]
    PB --> SYM
    SYM --> STEP["rules.step(sym)"]
    SYM --> TAPE["tape.push(sym)"]
```

- Keys: arrows or WASD to move, Space to place. Gamepad later.
- A tap of Space or of a direction shorter than one tick (or shorter than a slow frame) is still seen, because the press is latched until the next tick reads it; a latched direction wins exactly one tick, then whatever is still held resumes. Held directions are tracked per physical source, so ArrowUp + W hold "up" together and releasing one leaves the other.
- When two directions are held, the newest wins, which is how players expect corners to feel.

## 5.5 Talking to the chain

`chain/gno.js` is the only network code.

| Need | How | Wallet? |
|---|---|---|
| Today's day and seed | `vm/qeval` of `DayInfoJSON()` | no |
| Leaderboard | `vm/qeval` of `LeaderboardJSON(day)` | no |
| A ghost's tape | `vm/qeval` of `RunInputs(day, rank)` | no |
| Rules version check | `vm/qeval` of `Version()` | no |
| Save a run | Adena `DoContract` with `/vm.m_call` to `SubmitRun` | one approval |

The RPC address and chain id are settings in one file, so testnet and mainnet differ by one line. Network failures show a plain message and a retry button; the tape is kept in memory (and in `localStorage` until saved) so a failed save never loses a run.

## 5.6 Drawing

- three.js `WebGLRenderer`, one directional key light and a hemisphere fill from the theme tokens ([06-design-tokens-and-art.md](06-design-tokens-and-art.md)), soft shadows from the key light only.
- Squares that never change (walls, pillars, floor) are merged or instanced. Rocks and barrels are instanced meshes whose instances are hidden when cracked.
- Gnomes are glTF files with one skin and face shape keys; the lantern colour is set per player. Each is two skinned meshes sharing one vertex-coloured material: the body, and the face (brows and mouth, whose shape keys the moods move). See 5.6.1.
- What is drawn is decided only by the snapshot. Effects (sparks, dust, faces) are cosmetic and may use `Math.random`, because they never feed back into the rules.

### 5.6.1 Characters

Go games keep Update (change the state) apart from Draw (only read it), and a character is a plain struct plus a small state that picks its animation. We do the same with less: the rules are the Update, and the snapshot already holds each gnome as a plain struct (position, facing, flames, dizzy, out). `client/src/render/character.js` reads it once a frame and picks one look state; `GnomeView` poses bones and sets the face from that state alone.

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> walk: position changed this tick
    walk --> idle: position held
    idle --> place: place event, for 0.35 s
    walk --> place: place event, for 0.35 s
    place --> idle
    idle --> dizzy: dizzy > 0
    walk --> dizzy: dizzy > 0
    place --> dizzy: dizzy > 0
    dizzy --> idle: dizzy is 0
    idle --> out: out
    walk --> out: out
    dizzy --> out: out
```

| State | Picked when (first match wins) | Bones | Face when no event mood runs |
|---|---|---|---|
| out | `out` is set | none; the body tips over | sad |
| dizzy | `dizzy > 0` | arms flail, head wobbles, grit stars | dizzy |
| place | under 0.35 s since this gnome's place event | both arms reach down and back, spine bows | from danger |
| walk | position changed since the last tick | legs and arms swing | from danger |
| idle | otherwise | the head sways a little | from danger |

"From danger" reads the danger map under the gnome: 25 ticks or less to a blast is scared, 50 or less is worried, otherwise calm. Event moods (a smirk on placing, a laugh when a rival is knocked) override the face for a moment, as before. There is no entity system: four gnomes do not need one.

The engine side needs no change: `engine` already keeps each gnome as eight numbers in the snapshot, and anything added there would change the goldens and the wasm parity.

## 5.7 Budgets

| What | Budget | Why |
|---|---|---|
| Frame time on a mid laptop | 16 ms at 1080p | 60 fps |
| Draw calls | under 150 | Instancing for squares |
| First load (gzip) | under 4 MB: wasm about 0.7 MB, three about 0.2 MB, five gnomes about 2 MB after reduction | Judges open it once, quickly |
| Rules step + snapshot | under 0.5 ms per tick | 20 ticks a second leaves plenty |

These are targets, measured in the browser before the demo ([07-testing.md](07-testing.md)).

## 5.8 Logging

One console line per run end: rules version, day, ticks, score, hash (**P-observe**). Nothing about the player beyond their address after they connect.

## 5.9 As built (13 December)

The client is written and every check that can run in this repo passes: the unit tests, a whole autopilot run drawn through the board, gnomes and effects in Node with every matrix finite, the four gnome models loading with their face keys and all six bones, and each model held to the web budget (two meshes, one material, under 15,000 triangles and 600 KB). What has **not** been checked yet, and where it falls short of this page:

- **No browser has run it.** The build machine has no browser, so the page, WebGL, the import map, sound and the touch pad are untested on screen. First thing to do with a browser: `node scripts/serve.mjs`, open `/client/`, play a run, read the console line.
- **three.js is over its share of first load.** It is about 420 KB gzip (core 292 KB, module 130 KB) against 0.2 MB. The gnome models are now inside theirs: about 460 KB each, about 155 KB gzip, so the four on the board are about 0.62 MB gzip against 2 MB, and two draw calls each (8 for four) where they were about 35 each (about 140). See the table below.
- **Gnome models, before and after the web export (13 December, late).**

  | Gnome | Before: size, meshes, materials, triangles | After: size, meshes, materials, triangles |
  |---|---|---|
  | Bramble | 1.20 MB, 32, 16, 56,216 | 459 KB, 2, 1, 12,470 |
  | Flint | 1.32 MB, 39, 20, 61,908 | 469 KB, 2, 1, 12,760 |
  | Grum | 1.30 MB, 32, 15, 61,092 | 459 KB, 2, 1, 12,474 |
  | Ash | 1.53 MB, 37, 21, 73,792 | 457 KB, 2, 1, 12,472 |
  | Pip | 1.12 MB, 31, 16, 51,992 | 460 KB, 2, 1, 12,472 |
  | Tumble | 1.43 MB, 36, 19, 68,544 | 465 KB, 2, 1, 12,588 |

  The old export also lost the skin colour (faces and hands came out white) and Ash's hair tip, because those colours lived in shader nodes the exporter cannot read. The new export bakes them into vertex colours, so the game now matches the concept sheets. Compare [web-export-face.jpg](../concepts/characters/web-export-face.jpg) (old left, new right) and [web-export-lineup.jpg](../concepts/characters/web-export-lineup.jpg). The After column is the later whole-head rebuild (one closed head, eyes seated, a moustache per style, accessories placed on the head), which keeps the same budget: see [whole-head-bramble-quarter.jpg](../concepts/characters/whole-head-bramble-quarter.jpg) and [whole-head-lineup-front.jpg](../concepts/characters/whole-head-lineup-front.jpg).
- **The arms and legs never moved before.** three.js's loader drops the dot from bone names (`arm_up.L` becomes `arm_upL`), so the old lookup found only the spine and head. `gnomes.js` now looks bones up the way the loader stores them, and a test checks that every view finds all six.
- **The colour grade is a CSS filter** on the canvas, not post-processing, and there is no bloom. Cheap and never seen by the rules; a shader pass can replace it later.
- **The lantern is the client's own** (a brass cage, a flame and a halo), because the models carry none.
- **The chain code has only been tested offline**, against the message format. Reads, the Adena flow and the gas numbers in `chain/settings.js` need a testnet run, which waits for Esaiae's go-ahead (decision 0007).
- `dist/` is built by `scripts/pack.mjs` (about 11.6 MB unzipped, with a SHA256SUMS). Nothing publishes it.
