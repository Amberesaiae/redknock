# 3D front end study

Copied from the hackathon research doc on 13 December 2026.

> **Correction (15 December 2026):** the shipped client builds the rules
> with the **standard Go toolchain**, not TinyGo (decision
> [0004](foundations/decisions/0004-standard-go-wasm.md)). TinyGo below is
> the option this study weighed, not what Redknock uses.

## A 3D feel for Redknock, with the rules in Gno (13 December)

**The pick:** build Redknock the way Gnogolf is built. three.js draws a small tilted 3D mine with toon shading. The rules are one Go package that runs in three places: in the realm on gno.land, in the page as a small WebAssembly file built with TinyGo, and in `gno test`. Adena signs one transaction to save a score. Everything else is a static website.

### Art direction (Esaiae, 13 December)

Redknock has its own feel. Only Gnogolf's way of building carries over, not its look. Esaiae finds Gnogolf's colours muted and not very attractive, and wants Redknock's whole 3D look to be very refined and polished.

> **Updated later on 13 December:** Esaiae clarified that "bright" means best-practice lighting with a natural feel, not over-bright, and asked for theme changes. The full direction is now in [art-bible.md](art-bible.md), which rules where this section differs. An early 3D study (kept in the private research notes) adds what to learn from 3D bomb-grid games.

- **Colour:** natural and balanced. Earthy base colours, with saturation kept for what matters in play (the player's cap, fuses, flames, items).
- **Light:** physically based materials, one key light with soft shadows, a coloured fill, filmic tone mapping and a gentle grade per theme.
- **Themes:** each zone swaps palette, light, fog, weather and ambience through one data object, never the rules.
- **Motion:** smooth, springy easing on every move, bounce and pop. Nothing snaps or stutters.
- **Detail where the eye lands:** faces, caps, bombs and the lantern light get the most care. The mine around them stays simple and tidy.

### What the 3D games on gno.land actually do

**Gnogolf** (the closest match, and a gno.land staff member's game):

- three.js for the 3D, with cel shading and no textures. Plain TypeScript for the engine, React only for the menus on top, Next.js exported as plain files on Netlify. No server.
- The realm is the game. The page draws it and sends what the player decided (angle, power, the moment of release). The chain replays it, so nobody can fake a score.
- Free previews: every `Simulate*` call is a read (`vm/qeval`), a plain HTTP GET with no wallet and no gas. Only saving is a transaction.
- The aim line runs the realm's own code in the page. A script copies the `.gno` files as `.go` files and builds them with TinyGo to WebAssembly: 84 KB gzipped, against about 700 KB with Go's own WebAssembly build. Each page answer is checked against the chain's, and a parity test plays the whole course through both.
- The code is split so the picture never decides a rule: `lib/scene` (three.js) never imports the chain client, and the chain client knows nothing about three.js.
- Gnogolf already has gnomes and a mines world, so Redknock's gnomes and mine need a look of their own (lantern light, dark earth, red caps with faces).

**Akkadia** (a voxel world, beta on mainnet):

- Their docs describe a team-sized system: a game client for drawing and previews, an authoritative world server, a bridge, an internal API, workers on Kafka, PostgreSQL, Redis and object storage. Gno realms hold the state that belongs on chain (`user`, `item`, `personal_world`, `craft` and others).
- Sign-in is Google, Discord or Telegram, with a recovery phrase as another way in.
- Their docs don't name the engine, and I couldn't open the app from here, so I can't say which one it is.
- The lesson: Akkadia's feel comes from a full game client and servers. That is months of team work. Gnogolf shows one person can get a real 3D feel with no server at all.

### The stack, compared

| Option | Gets you | Costs you |
|---|---|---|
| **three.js** (pick) | Real 3D, light and shadow, about 170 to 190 KB compressed, the most examples, and Gnogolf as a working model on gno.land | You wire input, the game loop and the interface yourself |
| Babylon.js | More built in: inspector, GUI, physics | About 400 KB to 1.8 MB, a bigger API to learn, and physics a grid game doesn't need |
| Phaser 4 with an angled camera (2.5D) | The fastest route to something playable | Flat sprites, so the depth and lantern light Esaiae wants are weak, and the art has to be drawn at an angle |
| React Three Fiber | three.js inside React | One more thing to learn this week. Plain three.js with a little HTML on top is enough |

Build tool: Vite with plain TypeScript, exported as static files to GitHub Pages or Netlify. Next.js is optional; Gnogolf uses it, but it adds setup time.

### How the mine looks in three.js

- **Board.** A 13 by 11 grid. Floor tiles, pillars and crates are each one `InstancedMesh`, so the whole mine is a handful of draw calls. A broken crate is just hidden.
- **Camera.** A perspective camera with a narrow lens (about 35 degrees), tilted about 55 degrees down, so it reads like a tabletop diorama. A slight shake on each knock.
- **Toon look.** `MeshToonMaterial` with a three-step light ramp, plus outlines (the `OutlineEffect` add-on, or a slightly bigger black copy of each mesh drawn inside out).
- **Light.** One soft sky light, one sun light with a small shadow map, and a warm point light for each gnome's lantern (four at most). Ore uses glowing materials rather than more lights.
- **Gnomes made in code.** A cone for the red cap, a sphere for the head, a white half-sphere beard, a round body, little feet. No modelling or rigging needed. The face is a small canvas texture swapped by mood: smile, grin, giggle, gasp, dizzy spirals. Bounce and squash-and-stretch are done in code.
- **Bombs and knocks.** The bomb is a clay pot with a fuse spark that pulses faster as it burns. A knock is a plus-shaped flash of glowing boxes that fades over its 10 ticks, then puffs of dust (a `Points` cloud).
- **Emoji bubbles.** Small HTML labels over each gnome (`CSS2DRenderer`). Draw our own little icons, because system emoji look different on every computer.
- **The lantern runs low.** In the last 30 seconds, each floor tile's colour darkens by its distance from the centre, and the lights shrink. Dark tiles crumble.
- **Smoothness.** The rules tick 20 times a second; the picture runs at 60 frames and slides gnomes between ticks.
- **Sound.** Our own short sounds, made with Web Audio or a sound-effects maker, plus recorded giggles.
- **Optional dressing.** KayKit's Dungeon Pack and Kenney's kits are CC0 (free, no credit required) if we want barrels, torches or beams. Credit them anyway in the README.

### One engine, three places

- **The rules package** (`gno.land/p/<namespace>/redknock/engine`): whole numbers only, no floats, no maps (Go shuffles map order and Gno doesn't, so maps could make the page and the chain disagree), no clock, no `chain` imports. A small seeded random generator for the Daily Mine.
- **The realm** (`gno.land/r/<namespace>/redknock`): `SubmitRun(day, inputs)` replays the match with the package and keeps the score. `Render` shows the boards on gno.land. Read functions return JSON for the page.
- **In the page:** the same files copied as `.go` and built with TinyGo to WebAssembly, the way Gnogolf's `scripts/wasm.sh` does it. The page plays the match with the very code the chain will run.
- **Parity test:** play a few hundred random matches through `gno test` and through the WebAssembly file, and compare a hash of the final state.
- **If TinyGo fights us:** Go's own WebAssembly build works too (bigger, about 700 KB, fine for a demo). Last resort: a TypeScript copy of the rules, kept honest by the same parity test.

Integer rules make this easier than Gnogolf's case: Gnogolf had to match the chain's floating-point maths exactly, and Redknock has none.

### Connecting Adena

- `npm install @adena-wallet/sdk`, then `AdenaSDK.createAdenaWallet()`, `connectWallet()` and `getAccount()`.
- Saving a score is one `MsgCall`: `pkg_path` is the realm, `func` is `SubmitRun`, `args` are the day and the input string. With the SDK that's `makeMsgCallMessage` inside a `TransactionBuilder`; without it, `window.adena.DoContract` with a `/vm.m_call` message.
- Reading boards needs no wallet: `vm/qeval` or `vm/qeval_json` through the node's `abci_query`.
- Put the GnoConnect tags in the page (`gnoconnect:rpc`, `gnoconnect:chainid`) so wallets know which chain the site uses.
- Like Gnogolf, also show a `gnokey maketx call` command people can paste instead of using Adena.

### What's realistic alone before 18 December, 01:00 UTC

That's about four days from Sunday evening.

1. **Monday 14:** the rules package with tests (grid, moves, bombs, chains, knocks, seed), the realm with `SubmitRun` and `Render`, a local gas measurement with gnodev, then a deploy to the testnet.
2. **Tuesday 15:** the three.js board and gnomes from shapes, keyboard play, the rules in the page through WebAssembly, smooth movement.
3. **Wednesday 16:** Adena connect and save, boards read from the chain, the Daily Mine, the house gnome bot.
4. **Thursday 17:** the feel (faces, bubbles, dust, sound, the lantern running low), the static site, a demo video, the README. Make the repo public and submit on Thursday evening, leaving hours before the cutoff.

**What to cut first if behind:** shadows, bats, ghost races, the hall of gnome brains. **What must stay:** one mine, one bot, keyboard play, saving a score with one approval, a board read from the chain, and the replay check.

**The open risk:** replaying a whole match in the realm may cost too much gas. Measure it on Monday. If it's too high, cap rounds at 90 seconds or replay at 10 ticks a second.

### Sources

- Gnogolf README (stack, TinyGo aim line, free play, one transaction to save): https://github.com/alexiscolin/gnogolf
- Gnogolf client guide (reads are `vm/qeval`, rules a client must keep): https://raw.githubusercontent.com/alexiscolin/gnogolf/main/CLIENT.md
- Gnogolf `scripts/wasm.sh` (copying `.gno` to `.go`, TinyGo settings, 84 KB against 700 KB): https://raw.githubusercontent.com/alexiscolin/gnogolf/main/scripts/wasm.sh
- Gnogolf `web/lib` and `web/lib/scene` READMEs (how the code is split): https://raw.githubusercontent.com/alexiscolin/gnogolf/main/web/lib/README.md
- Akkadia architecture (services and where state lives): https://docs.akkadia.land/en/developers/architecture/
- Akkadia data and contracts (its Gno modules): https://docs.akkadia.land/en/developers/data-contracts/
- Akkadia sign-in: https://docs.akkadia.land/en/start/sign-in/
- Adena Wallet SDK for JavaScript: https://docs.adena.app/integrations/use-adena-wallet-sdk/javascript
- Adena `DoContract` with `/vm.m_call`: https://docs.adena.app/integrations/transactions/sign-and-send-a-transaction
- Gno JSON state queries (`vm/qeval_json`): https://docs.gno.land/builders/query-state-api
- GnoConnect tags: https://docs.gno.land/resources/gnoconnect
- three.js vs Babylon.js sizes and trade-offs: https://www.petercsipkay.com/blog/threejs-vs-babylonjs and https://github.com/endel/webgpu-webgl-benchmarks
- Phaser 4 and other engines, October 2026: https://html5gamesstudio.com/guides/html5-game-engines
- KayKit Dungeon Pack (CC0): https://kaylousberg.itch.io/kaykit-dungeon-pack
