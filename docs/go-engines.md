# Go game engines, Go 3D engines and polished Go games

Researched 13 December 2026 for Red Knock. This is a study of what Go already does well for games, so we can learn from it. We copy no one's code or art.

## The short answer

- Go's most polished games are 2D, and almost all of them run on **Ebitengine**. Several have shipped on Nintendo Switch and sold in the millions.
- Go does have 3D engines (**G3N**, **Kaiju**, **Tetra3D**, and **raylib-go** for basic 3D), but none has a finished browser target with modern 3D quality. Nothing in Go today matches a three.js scene in the browser.
- So the split we already chose holds: **Go (Gno) holds the rules, three.js draws the world.** What we take from the Go engines is how they run the game loop, move things, keep physics simple and make games feel good. Those lessons are written up as guides in [skills/](skills/README.md).

## Engines at a glance

| Engine | 2D or 3D | Browser (wasm) | Best at |
|---|---|---|---|
| Ebitengine | 2D (3D through Tetra3D) | Yes, official | Shipped, polished games on PC, web and Switch |
| raylib-go | 2D and basic 3D | Through an example and a community port | Quick prototypes, simple 3D models |
| G3N | 3D | "90% complete" by its own README | Full 3D scene graph with PBR and glTF |
| Kaiju | 2D and 3D | No (Windows, Linux, macOS, Android) | Fast Vulkan renderer with an editor |
| Tetra3D | 3D on top of Ebitengine | Yes (its examples run in the browser) | Small, stylised retro 3D scenes |
| Pixel 2 | 2D | No | A small, clean 2D library |
| Oak | 2D | Not checked | Scenes, events and collision in pure Go |
| Engo | 2D | Listed in its README, not checked | Entity-component-system design |

## Ebitengine (the one that ships games)

**What it is:** a 2D engine by Hajime Hoshi. Its idea is that "everything is an image": you draw images onto images, and the engine batches the draws and packs textures for you.

**Game loop:** you write three functions. `Update` runs at a fixed rate, 60 ticks a second by default. `Draw` runs once per screen frame. `Layout` sets the game's own screen size. Game logic lives only in `Update`, so it runs the same on a 60 Hz or a 144 Hz screen. This is the single most useful idea for Red Knock (see [the fixed-tick guide](skills/01-fixed-tick-loop.md)).

**Rendering:** sprites and shapes, with automatic batching, and custom shaders written in its own small language, Kage.

**Movement and physics:** none built in, on purpose. Games add a small collision library (resolv, Chipmunk's Go port `cp`, or Box2D ports), or do grid logic by hand.

**Browser:** yes. It builds with `GOOS=js GOARCH=wasm` and runs with Go's `wasm_exec.js`. Desktop is pure Go since v2.10. It also targets mobile and, with a licence, Switch, PlayStation and Xbox.

**What Red Knock learns:** count time in ticks, never in seconds; keep `Update` and `Draw` apart; let the renderer only read the game state, never change it.

## raylib-go

**What it is:** Go bindings for raylib, a C library for learning and making games. It has 2D, basic 3D (models, lights, shaders, skeletal animation) and audio.

**Game loop:** a plain `for` loop with `BeginDrawing` and `EndDrawing`. You choose fixed or variable steps yourself.

**Browser:** the main repo has a wasm example, and a community project (Raylib-Go-Wasm) exists because web builds were hard for years. It needs cgo or loads a shared library on desktop.

**What Red Knock learns:** a simple immediate-mode loop is enough for a small game. Not a fit for our page, because three.js already does 3D in the browser with less setup.

## G3N (Go 3D engine)

**What it is:** an OpenGL 3D engine in Go with a scene graph, physically based materials, lights, glTF, OBJ and COLLADA loading, sprite sheets, an animation system, spatial audio, a GUI, custom GLSL shaders and an experimental physics engine.

**Browser:** its README says WebAssembly is "90% complete". Desktop needs an OpenGL driver and a C compiler.

**Games:** Gokoban, a 3D box-pushing puzzle with elevators, won first place in the 2017 Gopher Game Jam. Its levels are plain text files, which is a nice idea for Red Knock's daily layouts.

**What Red Knock learns:** a scene graph of nodes (a gnome is a node holding a body, a cap and a lantern) and loading models from glTF. three.js works the same way, so the ideas carry over directly.

## Kaiju

**What it is:** a newer engine in Go on Vulkan, with a visual editor, 2D and 3D, skeletal animation, particle systems, a UI written in HTML and CSS, 3D sound and live shader reloading. Physics is a cgo-free Go port of Box3D.

**Browser:** no. It deploys to Windows, Linux, macOS and Android. The project says it is still under heavy development.

**What Red Knock learns:** particle systems built from several emitters, and editing shaders live while you watch. We get both in three.js.

## Tetra3D

**What it is:** SolarLune's 3D renderer that sits on top of Ebitengine. It is mostly software with some GPU help, aimed at a PS1 or N64 look. It loads glTF and DAE scenes from Blender (with an add-on), and has bone animation, vertex lighting, fog, particles, colliders and billboarded sprites.

**Browser:** yes. Its examples site runs them in the browser.

**What Red Knock learns:** baking lighting and ambient occlusion into vertex colours gives a soft, rich look cheaply. Our art direction wants the opposite of a retro look, but baked soft shadows on the tavern floor are worth stealing as a technique.

## Pixel 2, Oak and Engo

- **Pixel 2** (gopxl): a revived community fork of the Pixel library. Sprites, shape drawing, batching, matrix transforms and colour blending. Desktop only.
- **Oak:** a pure-Go 2D engine with scenes, an event bus, collision with ray casts, particles and audio.
- **Engo:** a 2D engine built around an entity-component-system design.

These are smaller and less active than Ebitengine. Their lesson for Red Knock is mostly what not to need: a game of 13 by 11 tiles and four gnomes does not need a full engine or an ECS (see [the rules guide](skills/02-deterministic-rules-in-go.md)).

## Helpful Go game libraries

- **resolv** (SolarLune): 2D collision shapes and checks. MIT.
- **cp**: a Go port of the Chipmunk2D physics engine.
- **donburi** and **ark**: entity-component-system libraries.
- **gween**: tweening with easing curves.
- **ganim8**: sprite-sheet animation.
- **awesome-ebitengine**: a curated list of everything around Ebitengine.

## Standout games made in Go

Go's best games are 2D, and the best-known come from **Odencat**, a small studio that builds its games on its own RPG engine on top of Ebitengine:

- **Fishing Paradiso:** over 2 million downloads.
- **Bear's Restaurant:** about 1.5 million downloads, and in 2021 the first Go game released on a console (Switch).
- **Meg's Monster** (2023): named among the 10 best indie games on Switch by TouchArcade in 2024.
- **Mousebusters** and **Snowman Story:** more Odencat titles.

Others worth a look:

- **Rakuen:** an RPG ported to Switch with Ebitengine.
- **Dr. Kobushi's Labyrinthine Laboratory:** a puzzle game on Steam and Switch.
- **Inside the Crystal Mountain:** on Switch.
- **NebuLeet:** a fast action game on Steam by quasilyte, who also writes a lot about making games in Go.
- **Gokoban:** the G3N 3D puzzle game above.
- **SolarLune's 3D platformer:** a work-in-progress game in Tetra3D with its own simple physics, shown in devlogs.

**An honest note on "elite 3D":** we found no Go game with modern, high-end 3D and movement. The polished Go hits are 2D, and the Go 3D engines are young or desktop-only. That is a gap Red Knock can stand in: Go rules that run on chain and in the page, with a 3D world drawn by three.js.

## What we take into Red Knock

1. A fixed tick for all game logic, with the picture smoothed between ticks.
2. Rules that are plain data in small arrays, with integers only, so the realm, the page and the tests always agree.
3. Movement that snaps to tiles in the rules and glides with easing on screen.
4. "Juice": easing, squash and stretch, hit-stop, screen shake, sparks and sound on every knock.
5. A scene graph with glTF models, baked soft light and a final colour grade, done in three.js to our own bright art direction.
6. Small wasm builds (TinyGo) checked against the realm by a parity test.

Each of these has its own guide in [skills/](skills/README.md).

## Sources

- Ebitengine: https://ebitengine.org/ and https://github.com/hajimehoshi/ebiten
- Ebitengine showcase: https://ebitengine.org/en/showcase.html
- Ebitengine on WebAssembly: https://ebitengine.org/en/documents/webassembly.html
- Ebitengine in 2021 (Tetra3D, Dr. Kobushi): https://ebitengine.org/en/blog/2021.html
- raylib: https://www.raylib.com/ and raylib-go: https://github.com/gen2brain/raylib-go
- Raylib-Go-Wasm: https://github.com/BrownNPC/Raylib-Go-Wasm
- G3N: https://github.com/g3n/engine
- Gokoban: https://github.com/danaugrs/gokoban
- Kaiju: https://kaijuengine.com/ and https://github.com/KaijuEngine/kaiju
- Tetra3D: https://github.com/SolarLune/tetra3d and its examples: https://solarlune.github.io/tetra3d.site
- Tetra3D on Handmade Network: https://handmade.network/p/208/tetra3d
- Pixel 2: https://github.com/gopxl/pixel
- Oak: https://github.com/oakmound/oak
- Engo: https://github.com/EngoEngine/engo
- resolv: https://github.com/SolarLune/resolv
- cp (Chipmunk2D in Go): https://github.com/jakecoffman/cp
- donburi: https://github.com/yohamta/donburi
- ark: https://github.com/mlange-42/ark
- gween: https://github.com/tanema/gween
- ganim8: https://github.com/yohamta/ganim8
- awesome-ebitengine: https://github.com/sedyh/awesome-ebitengine
- Odencat: https://odencat.com/
