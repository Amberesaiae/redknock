# Story, hub and look: the plan for 17 December

Esaiae's asks on the call of 17 Dec (02:13 to 02:27 UTC), in short:

- The first visit opens like a story that says why the game exists and why the gnomes fight.
- The menu is "blocky, musky, ugly", and "first appearance matters a lot".
- The game should feel like it has **one menu**: the camera starts close on a group of gnomes at work in the village, and on Start it moves down into the mine and the run begins.
- The leaderboard sits front and centre.
- The UI should feel genuine, learned from games known for strong UI, not faux wood.
- Scenery should match the story, livelier, zone by zone.
- No drift from what the gno.land judges ask for.
- The character work taught one lesson: check every visual in real screenshots against the concept art before calling it done.

The story itself is in [lore.md](lore.md). This page is how it reaches the screen, and in what order, before entries close on **18 Dec 2026, 01:00 UTC**. Nothing here changes a rule, the tape format, the realm or gas.

## 1. The story on every screen

One idea carries everything: **the Ember Heart has gone cold; one Knocker's spark a day relights it; the mountain remembers who.** Each screen says one beat of it, and the chain is part of the world, not a footnote.

| Screen | Beat | The chain, in world words |
|---|---|---|
| First visit (story, 5 cards, skippable) | Knockhollow, the cold Heart, the Red Knock, two minutes, the Keeper | "Their name is carved into the mountain on Gno.land, where every run is replayed knock by knock." |
| Hub (the one menu) | The village at dusk, gnomes at work, lanterns dimming | **The Keepers wall**: today's top 10 read live from the mainnet realm. "The mountain set today's seam" with the countdown to the next. |
| Pick a Knocker | Each Knocker's reason to go down (one line each, lore.md) | — |
| Zone chapter card (on Start, 2 s) | Which depth today's seam is in, one line from a gnome who knows it | "Today's seam, set by the mountain: the Crystal Hollow." (the daily seed) |
| In the run | The Deep wakes at 0:20; last gnome still lit claims the seam | — |
| Results | Light brought home, where you'd stand on the wall | "Carve it into the mountain" (save). "The tally-keepers replay every knock before they carve it." (the realm replays the tape) |
| Saving (one or two approvals) | Carving | "Part 1 of 2: the tally-keepers check your first minute." Plain wallet words stay beside it. |
| After a save | The payoff | "Your name is on the mountain." with your rank, and a link to the realm page. |
| Watch a run | An old Knocker's run, replayed from the mountain | The tape read back from the realm, played by the same rules. |

**One reconciliation with the canon.** In a run, the last gnome still lit claims the seam (the engine's existing last-gnome bonus). Across the day, the Knocker who brought up the most light, the top score on the wall, is the **Keeper of the Spark**. Both are true and the copy keeps them apart.

**Words.** Charge, knock, reach, flames, kit, seam, the Deep, carve, the mountain. Never "bomb", "lives" or "power-ups" on screen.

## 2. The hub: one menu, in the world

What Esaiae described, built inside the 3D scene the game already runs. Client only, no new requests beyond the reads the game already makes.

**The set.** A slice of Knockhollow on the terrace behind the board: two or three round-door cottages, lamp posts with halos (the same instanced posts as the board), a few pines and mushrooms, the guild arch over the mine mouth, a cart of emberstone. Built from the existing helpers in scenery.js (roundedBox, rock, pineGeo, cartGeo, instanced). Static, so its shadows are drawn once and frozen.

**The gnomes at work.** Four Knockers from the approved GLB models (gnomes.js loadModel, the same characters as the run, never stand-ins in the hub shot): one tends a lantern (arm up, slow), one carries ore (walk cycle on a short loop), one sharpens a pick at a stone (arm swing), one leans on the arch and watches (idle, head turns). Loops come from character.js boneTurns with the existing bones; no new rigs.

**The camera.** Starts close and low on the group, about eye level with the gnomes, the lanterns behind them warm against a cooling sky. On **Start**, one continuous move: a 2.2 s ease that pulls back, rises and drops through the mine mouth to the run's camera. Any key or tap skips it; with reduced motion it cuts. After the first visit the move is quicker (1.2 s). The Director's moments are off while it runs.

**The panels**, glass over the scene, never covering the gnomes' faces:

- **Today's seam:** the zone name, its chapter line, the countdown to the next seam, and **Go down** (primary).
- **The Keepers wall:** today's top 10 from the mainnet realm, your best and where it stands. A quiet line when the realm can't be reached: "The mountain is quiet right now. Your run still counts here."
- **Yesterday's Keepers** (the day before's top 3), **your runs** (from this browser), and **watch a run** (replays a tape from the wall).
- Settings, How to play and the story sit as small labels, one press away.

**Phone budget.** No new shadow casters. The village adds about 12 draw calls through instancing. The hub renders at the same capped pixel ratio as the run. If a phone drops frames, the low quality tier skips the cottages' detail and two of the gnomes.

**As built (steps 2 and 3, 17 Dec).** `client/src/render/camp.js` builds the camp on a ledge above and behind the board, out of the play camera's frame: worn cobbles, a rock wall with the timbered mouth of the old workings glowing ember red, a lamp post, two strings of lights, a cart of emberstone on rails, a grindstone, crates, mushrooms, moss and a tally board. Your Knocker stands at the front holding a lantern and waves now and then; three crew from the approved models work behind (`crewFor` picks them so none repeats you): one polishes the lamp, one carries ore from the pile to the cart, one sharpens a pick with sparks. The camera holds a pose per screen shape (wide, square, phone upright) and on Play runs one crane move, a cubic curve that rises off the ledge and comes down onto the board's camera, 2.2 s the first time on a device and 1.2 s after, a cut with reduced motion, and any key or tap skips it; the run and the HUD wait until it lands. The title is three columns on a wide screen (the way in on the left, the camp clear in the middle with your Knocker's words and the cast below, the Keepers wall on the right) and one column on a phone with a clear band for the camp. The Keepers wall (`client/src/ui/keepers.js`) reads today's or yesterday's top 10 from the mainnet realm, with Watch on each line (the run is replayed from its tape on chain), says where your best today would stand, and says so plainly when the realm can't be read or the build plays offline. One light, no new shadow casters, instanced stones.

## 3. The look: one UI language

We studied eight games with well-loved UI. What we take from each:

| Game | Type | Colour and light | Menus in the world | Motion and feedback | What Red Knock takes |
|---|---|---|---|---|---|
| **Hades** | Engraved small caps with wide spacing for labels, plain text for reading | A warm black, closer to coal than grey; accents come from light sources (fire, spirit teal) as glows and thin lines, never big fills | The House's menus are things you walk up to (the mirror, the contractor), not one big menu; three tiers: always on, in the world, one press away | Snappy and crisp; menus unfold from the centre | A coal-warm ground, lantern light as the only accent, small-caps labels over plain body text, panels that unfold fast |
| **Slay the Spire** | One sturdy slab serif everywhere | Near-black with gold reserved for the words that matter | Nothing more than one press deep | Hover tips on every part, gone when you move away | Gold (our lantern) only on what matters: the score, your rank, the primary button; tips on every HUD part |
| **Hollow Knight** | Few strings, ornament drawn from the world's own architecture | Pale on dark, quiet | Signs and maps are things in the world; the HUD is three icons | The map doesn't pause the game | A small HUD; ornament only from the mine (a carved line, a lantern), never stuck-on texture |
| **Ori and the Will of the Wisps** | Light, elegant, sparse | Light is the hero; glowing things get a soft dark halo behind them so they stay readable | Menus float over the living world | Everything reacts to you: plants bend, the world shakes on a hit | A soft dark backing behind bright text and effects; the scene keeps moving behind every panel |
| **Deep Rock Galactic** | Bold, utilitarian, readable from far | Darkness is the setting; light is what you bring (flares) | The hub is a place: terminals, a bar, a mission board you walk to | Light reveals space; glowing hazards stay visible in the dark | The mine is dark and the lanterns make the space; the Keepers wall is a thing on the mountain, not a table |
| **Dorfromantik** | Minimal, few text boxes | Soft painterly colour, idealised | The board is the menu; very little UI | Small, satisfying animations on the action you do most | The action you do most (setting a charge, a knock) gets the best feedback; nothing on screen that isn't needed |
| **Townscaper** | Almost none | Warm, toy-like | No menu at all; you play straight away | Every click answers with a gentle build | Let the first press do something lovely; keep the first screen nearly wordless |
| **Tunic** | A manual you collect, pages that feel printed | Light sets the mood; a soft glow over the frame | Help lives in an object from the world | Discovery feels earned | How to play as pages from the guild's own handbook, kept short |

**The rules we keep, from all eight:**

1. **Lantern glass, not wood.** Panels are dark smoked glass over the live scene: a 1 px warm hairline edge, a soft lantern glow from above, a gentle blur. No wood grain, rivets or brass plates anywhere.
2. **Light is the only accent.** Lantern amber marks what matters and what you can press; ember red only for the primary action and danger; crew colours only for crews. Everything else is warm neutrals on coal.
3. **Two voices of type.** Small caps with wide spacing for labels and headings (the carved voice); a plain readable face for sentences. Sizes from the existing scale (--t-*), never new ones.
4. **Three tiers.** Always on: flames, time, score. In the world: crew colours, lantern glow, the cave-in edge. One press away: tips, How to play, settings. Never two presses.
5. **Readable light.** Bright text and effects get a soft dark halo behind them, as Ori does, so they read over a busy scene.
6. **Motion that answers.** Panels rise and fade in 180 to 240 ms with --ease-out; presses scale to 0.98; the primary button breathes once on show. Reduced motion turns all of it off.
7. **Clarity over texture.** If a decoration doesn't help someone read or choose, it goes.

## 4. Scenery per zone: five chapters of the Deep

Each zone is a chapter. On Start a card shows its name and one gnome's line (2 s, skippable), and the scenery around the board tells the same story.

| Zone | Chapter line | Scenery and light |
|---|---|---|
| Mossy Upper Workings | "The top of the Deep. Moss, roots and the last of the daylight." (Pip) | Moss, roots through the timber, fern clumps, warm lamp posts; the warmest light |
| Lantern Galleries | "Where the old guild hung its lanterns. Most of them still burn." (Grum) | Rows of hanging lanterns along the terrace, rope bridges, carts on rails |
| Crystal Hollow | "Crystal that rings when you knock near it. Mind your ears." (Flint) | Blue-white crystal clusters with soft glow, cool rim light, fewer lamps |
| Frost Shaft | "Cold enough that your breath hangs. The Heart is close and still cold." (Hazel) | Frost on the timbers, pale mist low over the floor, icicles on the terrace edge |
| Ember Deep | "Right above the Heart. If it wakes anywhere, it wakes here." (Ash) | Ember seams glowing in the walls, a faint pulse of red light, drifting sparks |

Height fog (a low mist that thins upward) helps the deeper zones without any post pass.

**As built (17 Dec).** `client/src/ui/chapter.js`: after the camera lands, a day run or a practice cave opens on its chapter card ("Chapter Three of the Deep", the zone's name, the line above with the speaker's portrait) for 2.2 s on a band of shade across the board; any key or tap starts the run. The results screen speaks the same way: "The seam closes", "Your lantern went out", "Last lantern still lit!", says where the run would stand on today's Keepers wall when the wall was read, and the save button reads "Carve it into the mountain" with a tip that says it saves on Gno.land.

## 5. Three.js techniques we use, and what we skip

From the three.js manual, the three.js forum's mobile thread, Codrops (*Building Efficient Three.js Scenes*, 2025; *The Sleepers*, 2026), Three.js Journey's performance lesson and current skill write-ups on phone budgets:

- **Pixel ratio capped** at 2 and lowered when frames drop (perf.js already does this).
- **One shadow caster**, a 1024 map; static scenery's shadows drawn once (`shadowMap.autoUpdate = false`, `needsUpdate` on change).
- **Fake the expensive light:** additive glow sprites and light pools under lamps instead of more lights; contact shadows as soft planes.
- **Instancing and merging:** draw calls under about 100 on phones; watch `renderer.info.render.calls`.
- **Tone mapping in the main pass** (AgX or ACES, already there) instead of a post chain; no bloom on phones, and if bloom ever comes, high quality on desktop only, at half resolution.
- **Height fog** in the shader (`onBeforeCompile`), as in *The Sleepers*, for the mist in the deeper zones.
- **Camera moves** are eased tweens of position and target, with the Director's push-ins off while they run.

## 6. The demo video, shot by shot

1. Black, then the cold Ember Heart (story beat 2). Voice or caption: "The Ember Heart has gone cold."
2. The hub: gnomes at work in the village, lanterns dimming. "Each day the mountain opens one seam."
3. The Keepers wall, live from mainnet. "The best Knocker's name is carved into the mountain, on Gno.land."
4. Go down: the camera move into the mine, the zone card.
5. Twenty seconds of play: a knock, a chain, kit, the cave-in.
6. Results: "Carve it into the mountain", the Adena approval, the name on the wall and on the realm page.
7. The realm page in gnoweb: the board, rules v4, the replay check.
8. Close on the village, the Heart a little warmer.

## 7. Order of work

Each step ends with desktop (1280×800) and phone (390×844) screenshots compared against the first concept art and this page, the checks passing, a push to main and, on Esaiae's yes of 17 Dec, a republish of the game page and public repo.

| # | Step | Done by (UTC, 17 Dec) |
|---|---|---|
| 1 | This plan; lantern glass across every panel; the story opening and title checked in screenshots; republish (mainnet saves go live) | 05:00 |
| 2 | The hub: village set, four gnomes at work, the camera move on Go down | 10:00 |
| 3 | The Keepers wall from mainnet, yesterday's Keepers, your runs, watch a run | 13:00 |
| 4 | Zone chapter cards and per-zone scenery; results and saves in story words | 17:00 |
| 5 | DoraHacks text and gallery, demo shot list, final republish | 20:00 |
| — | Slack for fixes before the close | 01:00 on 18 Dec |

If time runs short, steps 1 to 3 are the ones that matter: the first look, the one menu and the leaderboard up front.
