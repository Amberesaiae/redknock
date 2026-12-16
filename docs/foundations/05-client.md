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
    ui/screens.js       cards, HUD and crew strip, banner, kit note, Knocker picker, leaderboard, touch pad
    ui/kitnote.js       the words of the kit note (what a pickup gave, or "Satchel full")
    ui/savenote.js      the words of saving: one approval or two, failures, resume after reload
    ui/prefs.js         settings and each day's best on this device
    audio/audio.js      Web Audio; every sound made in code
    chain/settings.js   which chain (ships offline)
    chain/gno.js        queries (qeval, qrender) and Adena saves (one or two parts)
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
- The player's own gnome is the exception (`render/motion.js`): interpolation draws one whole tick (50 ms, a tenth of a square) behind the rules, and a press shows nothing until the next tick runs, which reads as sluggish. When the next input is known (keys in a played run, the tape in a replay) the player's gnome is drawn from the newest snapshot forward along the step the rules will take with that input, at the rules' pace, and faces the way it is about to go on the very next frame. A wrong guess (a wall, a gnome in the way) is eased out over about 45 ms instead of snapped, and a start the rules just refused is not guessed again. Bots and the autopilot keep plain interpolation. Drawing only: the rules never read it.
- The 250 ms cap stops a "spiral of death" after a tab was hidden: the game slows rather than racing to catch up. Pausing (tab hidden, menu open) stops ticking entirely; the tape is unaffected because it records ticks, not time.
- A ghost replay runs the same loop with the stored tape as the input source.

## 5.4 The input pipeline

```mermaid
flowchart LR
    KD["keydown / keyup, touch pad"] --> H["held directions per source,<br/>newest pressed first"]
    KD --> PB["place or direction pressed?<br/>(latched until the next tick)"]
    H --> SYM["symbolForTick(step dir):<br/>dir = latched press, else carried tap,<br/>else newest held or 0<br/>place = latch; clear latches"]
    PB --> SYM
    SYM --> STEP["rules.step(sym)"]
    SYM --> TAPE["tape.push(sym)"]
```

- Keys: arrows or WASD to move, Space to place. Gamepad later.
- A tap of Space or of a direction shorter than one tick (or shorter than a slow frame) is still seen, because the press is latched until the next tick reads it; a latched direction wins exactly one tick, then whatever is still held resumes. Held directions are tracked per physical source, so ArrowUp + W hold "up" together and releasing one leaves the other.
- When two directions are held, the newest wins, which is how players expect corners to feel.
- A tapped direction keeps its turn until the rules can act on it. A tap straight ahead mid-step is carried and sent again on the next square centre, so tapping keeps the gnome walking instead of stopping it a square later; a tapped turn is carried to its corner even while an older key is still held (otherwise the held key, straight ahead, cancels the buffered turn the next tick). A carry is spent once it has counted (sent on a centre, a reversal, the corner taken or dropped) and is replaced by any newer press. Only the symbols sent change; the rules decide what they do, and the tape records exactly what was sent, so replays and scores are untouched.

## 5.5 Talking to the chain

`chain/gno.js` is the only network code.

| Need | How | Wallet? |
|---|---|---|
| Today's day and seed | `vm/qeval` of `DayInfoJSON()` | no |
| Leaderboard | `vm/qeval` of `LeaderboardJSON(day)` | no |
| A ghost's tape | `vm/qeval` of `RunInputs(day, rank)` | no |
| Rules version check | `vm/qeval` of `Version()` | no |
| Where a long run is split | `vm/qeval_json` of `PartTicks()` (1200 if the read fails) | no |
| A waiting part one | `vm/qeval` of `PendingJSON(addr)` | no |
| Save a run of PartTicks ticks or fewer | Adena `DoContract` with `/vm.m_call` to `SubmitRun(day, tape, claimed)` | one approval |
| Save a longer run | `StartRun(day, tape, claimed)`, then `FinishRun()` | two approvals |

The RPC address and chain id are settings in one file, so testnet and mainnet differ by one line. Network failures show a plain message and a retry button; the tape is kept in memory (and in `localStorage` until saved) so a failed save never loses a run.

### 5.5.1 Saving in two parts

A full run costs about 2.96 billion gas to check in one transaction on a real node, right at the 3 billion block limit (realm spec [4.12](04-realm.md#412-saving-a-long-run-in-two-parts)). So a run longer than the realm's `PartTicks()` (1,200 ticks) is checked in two transactions and the player approves twice in Adena. The rules and the score do not change; a run of 1,200 ticks or fewer still uses `SubmitRun` with one approval.

```mermaid
stateDiagram-v2
    [*] --> priced: press save (prepareSave reads PartTicks, PendingJSON, prices)
    priced --> part1: "Approve part 1 of 2 in Adena"
    part1 --> checked1: realm's PendingJSON matches the run
    part1 --> priced: refused or closed (nothing saved; run kept)
    part1 --> unconfirmed: wallet quiet and realm shows nothing ("Check again")
    checked1 --> part2: "Part 1 checked. Approve part 2 of 2"
    part2 --> saved: realm shows the run (board or run count)
    part2 --> waiting: refused or closed ("Finish saving (part 2 of 2)")
    waiting --> part2
    part2 --> again: realm says no run to finish ("Start saving again")
    again --> priced
    saved --> [*]
```

- **Each part is priced on its own,** by simulation when a simulator is wired in, otherwise by `MEASURED_PART_GAS` plus 15%: measured on a real node at 1.53 to 1.64 billion for part one and 1.47 to 1.59 billion for part two, so the fallback asks for at most 1.89 billion, well under the limit. Part two cannot be simulated before part one is on chain, so the first note shows part two's estimate and part two is priced again once part one is checked. The note shows both fees before the first approval.
- **Confirmation reads the realm.** Part one is confirmed when `PendingJSON(addr)` shows the run; the run is confirmed as before, from `LeaderboardJSON` or `PlayerJSON`. Wallet success alone confirms nothing.
- **Matching rule.** The realm's waiting run belongs to the run on this device only with the same day, claimed score, ticks and tape (`PendingJSON` returns the tape), and only while its day can still be saved (today or yesterday). A waiting run that does not match is never finished: saving starts again from part one, and the note says that this replaces the waiting one.
- **Resume.** Just before part one is sent, the device notes the account that sends it (and marks the note confirmed once the realm shows part one). After a reload, the title card's saved-runs note reads that account's `PendingJSON`, a free read with no wallet, and offers "Finish saving (part 2 of 2)" when it matches, "Start saving again" when part one was checked but no longer waits, or "Already saved" when part two landed after all. Pressing save always reads the realm again first, so nothing recorded is paid for twice.
- **Words** live in `ui/savenote.js`: "Approve part 1 of 2 in Adena (about X)", "Part 1 checked. Approve part 2 of 2 in Adena: about Y", "Finish saving (part 2 of 2)", "Start saving again". `CancelRun()` is built but not sent: a new `StartRun` replaces the account's waiting run, and the realm clears expired ones.

## 5.6 Drawing

- three.js `WebGLRenderer`, one directional key light and a hemisphere fill from the theme tokens ([06-design-tokens-and-art.md](06-design-tokens-and-art.md)), soft shadows from the key light only.
- Squares that never change (walls, pillars, floor) are merged or instanced. Rocks and barrels are instanced meshes whose instances are hidden when cracked.
- Gnomes are glTF files with one skin and face shape keys; the lantern colour is set per player. Each is two skinned meshes sharing one vertex-coloured material: the body, and the face (brows and mouth, whose shape keys the moods move). See 5.6.1.
- Drawing stays cheap without looking cheaper (`render/perf.js`): instanced meshes that share a material all carry instance colours, and shadow casters of each kind share their own depth material, so three.js never re-picks a shader per draw; additive double-sided glows draw in one pass, not two; static parts outside the key light's shadow box cast no shadow; every shader, hidden ones included (the knocked-silly stars), is built and linked when a cave or a cast is built rather than mid-run; and on a device that cannot hold about 45 fps (median of 90 frames of play) the pixel ratio steps down 2 → 1.5 → 1.25 → 1, then the shadow map halves. Depth, light and shadows always stay.
- What is drawn is decided only by the snapshot. Effects (sparks, dust, faces) are cosmetic and may use `Math.random`, because they never feed back into the rules.
- **Clarity first, then weight** (play verdict, 16 Dec: "I want the game to have clarity to it"). Every effect has to help the player read the board or it goes. All of it is drawing; none of it is read by the rules.
  - *Who is who* (`render/gnomes.js` `CREW`, `MARKS`): the gnome models are drawn as they were made, with no rim light, tint or crest on top, so each Knocker's face, colours and silhouette are their own. Each crew has one mark: a ground ring in its slot's shape (round and doubled for the player, square, triangle, broken), the same shapes as the crew strip in the HUD. The ring is depth tested, so the gnome standing in it is drawn over it and nothing ever crosses a face. Every gnome carries its lantern (a small glow, not a cloud); only the player's gnome stands in its lantern's light pool and has a small, still marker above its head, clear of the face.
  - *Walking* (`render/feel.js`, `render/personality.js`): footfalls are counted from the ground a gnome covers on screen. Each Knocker has a gait of their own: bouncy (Bramble, Tumble: a high bob, a squash on each landing), heavy (Grum, Nell: long planted steps and a waddle), quick (Flint, Pip, Wren: short light steps, leaning in) or swagger (Ash, Hazel: easy strides, hips swinging). A gait changes the number of steps to a square (1.6 to 2.6) and how the body moves over them, never the pace: every gnome still covers a square in 10 ticks. Each footfall kicks a puff of dust and plays a footstep, as hard as the gait lands; a gnome leans into a walk on a spring and rocks back on a stop. All of it sits on top of the drawn position: the player's gnome is still drawn exactly where `render/motion.js` puts it, with no lag added (`test/feel.test.mjs` and `test/personality.test.mjs` check this tick by tick, for every gait).
  - *Standing and reacting* (`render/personality.js`): a gnome standing still for a second fidgets now and then in its own way (hops on the spot, a slow look round and a shrug, a quick glance both ways, weight onto one hip), never in step with the others. Short body beats ride on top of the face's moods: a hop on a pickup, a nod on setting a charge, a duck and lean back when a knock goes off within 2.5 squares, a jolt when knocked silly (the dizzy state follows). `reactionsFor` picks them from the events alone.
  - *Solid squares* (`render/board.js` `BLOCK`): breakable rock is a round, craggy boulder most of a square across, light in value with two dark crack seams over its crown; pillars, which never break, are square cut stone a step darker. Shape and value tell them apart before colour does. Barrels are fat with hoops; every solid square sits in a soft dark footprint, so the mine reads dense and grounded while the floor lanes stay visible.
  - *Camera moments* (`render/camera.js`): small and short, and only on the beats that matter: a chain of four or more charges, the player's own gnome knocked silly, the cave-in starting and the run's end (which holds behind the results). A moment pushes in by at most 7% of the camera's distance and is over within about a second. A knock shakes the camera a little, more for bigger reach and nearer the player: about 2 px for an ordinary knock at 1280x800 and under 9 px at the most, for a big chain at the player's feet. The camera only moves closer along its own line of sight and never turns, so the controls feel the same; a push-in that would put the player's own gnome near the edge or under the HUD is halved until it does not. "Reduce flashes and shake" or the system's reduced-motion setting turns all of it off. Moments are decided from the events alone (`test/camera.test.mjs`).
  - *Kit notes* (`ui/kitnote.js`): one line, the kit and its level ("Powder horn · Reach 3 of 6"), shown for under two seconds; only the run's first note adds a few words on what kit does.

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
| walk | position changed since the last tick | legs and arms swing as far as the gait says | from danger |
| idle | otherwise | the head sways a little, and the gait's fidget now and then | from danger |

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
