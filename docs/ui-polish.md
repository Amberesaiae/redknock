# UI and asset polish

Esaiae's ask (15 December): the game must look considered, not murky or generic, with every block, power-up, menu and component well made. This page records the principles the polish pass follows, so later changes keep to them. The [art bible](art-bible.md) still rules the world's look; this page adds the rules for menus, HUD, pickups and feedback.

## The look in one line

Lantern light on dark stone: dark warm cards, one ore-gold accent, cream text, and a board that reads at a glance in every zone.

## Board readability

- **Value bands:** background darkest (boulders outside the ring), floor calm and mid, walls darker than the floor, pillars and loose rock lightest, interactive things most saturated.
- **One light direction:** each zone keeps one key light and a coloured fill, so shadows fall the same way on every block.
- **Silhouettes:** pillars have a rounded body and a wider cap, walls carry a cap course, barrels have staves, hoops and a lid. Each solid reads by shape, not only by colour.
- **Floor:** a faint checker so squares can be counted, kept low in contrast so it never fights the props.
- **Zones:** every zone must pass the squint test (pillars and rock clearly lighter than floor). Darker zones get a stronger key and fill rather than a brighter floor.
- **Fog** thins with camera distance, so a phone held upright still shows the whole board.

## Power-ups

- Three kinds only, each with its own silhouette: the satchel (more charges), the horn (longer reach), the boots (kick).
- Brass and iron trim on each, so they read as made things, not coloured blobs.
- Presence: a soft bob and turn, a tinted glow disc, a slow ring and a light beam rising from the square, in the kit's own colour.
- Spawn pops in with a small overshoot; pickup bursts into sparks in the kit's colour, plays a rising three-note chime, and bumps the matching HUD value.

## Menus and cards

- Dark panel on a darker page, a thin gold hairline at the top of each card, a small mono kicker above each heading.
- One primary action per screen in ore gold; secondary actions are ghost buttons; minor links are text.
- Children rise in a short stagger (about 40 ms apart) when a card opens; exits are shorter than entrances.
- Cast picker shows a drawn portrait of each gnome (headwear, beard or hair, coat), not a coloured dot. On a phone it becomes a swipe row.
- Settings use switches, a filled range and a plain select, all in the same tokens.

## HUD

- Read in about 200 ms: icons first, values in tabular numerals, labels small and mono.
- Stable anchoring: the bar never reflows when a number changes.
- A value bumps when it goes up, the timer pulses in its last seconds, and nothing else moves.

## Motion

- About 80 ms for a press, 160 to 200 ms for small changes, about 240 ms for cards. Ease out on entry.
- Reduced motion turns off rises, bumps, pulses and the results count-up.

## Tokens

- All UI colours live in `client/design/tokens.json` under `ui`; `scripts/check-tokens.mjs` checks text contrast (4.5:1 at least) and the danger distance for scenery.
- Kit glow colours live under `core.kitGlow`.

## Checking a change

Shoot every screen and zone before and after, on desktop and a 390 by 844 phone, and look at the five zones side by side. `?look=<theme>` previews a zone's look in watch mode without changing any rule.

## Second pass: lively, never flat (15 December, Esaiae on a call)

- **Scenery:** a stepped stone terrace around the ring, lamp posts with lit lanterns and warm light pools, and each zone's own props beyond it: trees, roots and mushrooms in the Mossy Upper Workings, a mine cart and crates in the Lantern Galleries, glowing crystal clusters in Crystal Hollow, snowy pines and ice in the Frost Shaft, ember vents and charred trees in Ember Deep (`client/src/render/scenery.js`, colours under each theme's `scenery` tokens). Tall props stay at the back and sides; the front gets only small ones.
- **Brighter zones** closer to the concept art: warm tan floors and lighter stone.
- **Surface detail:** stone, rock, wood and paper textures made in code, used as colour and bump, so blocks show chips and cracks and barrels show staves and grain.
- **Light pools, not rings:** each gnome's lantern lights a soft pool on the floor in its colour; the player's is wider and brighter.
- **Pictures from the real models:** the picker portraits are rendered from each Knocker's own glTF model, and the HUD, title and tab icons from the game's own charge and kit models (`client/src/render/thumbs.js`). The drawn versions stay as the fallback.
- **Wordmark:** RED in red enamel and KNOCK in brass, cut deep with a lit bevel and worn grain (an SVG filter in `index.html`).

## Third pass

- **Moss that grows:** each zone's `scenery.moss` in `tokens.json` sets how much moss grows (0 to 1). The Mossy Upper Workings grows clumps on wall and pillar tops, moss hanging down the inner wall faces, more floor patches and clumps on the terrace; the Lantern Galleries gets a little. All of it is scenery and never touches the rules.
- **Ember Deep lifted:** lighter stone, a stronger warm key and fill, and thinner fog, so it reads as clearly as the other zones while staying the warmest.
- **Crafted cards:** every card is a dark oak board (grain drawn by an SVG noise filter, no image to fetch) in a brass frame with a rivet in each corner. The main button is a thick brass plate with embossed letters that sinks when pressed; the others are riveted iron plates; the Knocker tiles are slots carved into the board, and the chosen one gets a brass edge. Colours are mixed from the token variables.

## Integration with the address-all fixes (15 December evening)

This branch reconciles the polish above onto the address-all tree (rules
v4). Where the two disagreed, the look above wins and the address-all
behaviour wins; in particular:

- **Honest offline copy:** while no chain is configured, Play again is the
  primary results action, saving is "About saving this run" with the
  offline note shown up front, and the title button reads "Leaderboard
  (offline build)". The gold "Save to the chain" primary only appears
  when a chain is actually configured.
- **Landscape phones fit:** at 844x390 the title card is one screenful
  (no tagline/kicker, five-column cast, compact wordmark) with Play
  visible without scrolling; short desktop windows keep the whole card,
  pending-run line and footer included.
- **Gnomes stay identifiable:** the lantern light pool is kept, and the
  address-all identification ring (depth-test off, player wider/brighter)
  sits over it; the front wall is cut down (cap course on the cut top)
  and the camera tilt is the address-all 60 degrees, so edge rows read.
- **Perf/quality govern scenery too:** fog density and camera-distance
  thinning, grade tiers (full/reduced/off), pixel-ratio and shadow caps
  are the address-all ones; scenery props already respect Low quality,
  and scenery is disposed on rebuild. Oak grain is at half strength so
  it stops fighting body text; Frost Shaft and Crystal Hollow walls are
  darkened so those zones pass the squint test.
- Rules are **v4** (footer and console), not v1.
