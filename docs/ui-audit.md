# Menu and HUD audit, and the type system (16 Dec)

Esaiae on a call: the menus look murky, the type was "just dropped in
anyhow" with no hierarchy, and a new player can't tell how the game works.
This page is the audit that came first, the type system it led to, and what
changed. Before and after shots: `redknock-concepts/polish/v4/` in the
project files.

The audit used the design-critique and accessibility-review frames, and the
public typography guidance of two design skills, Impeccable's `typeset`
reference and Taste Skill's house rules, read as reference only.

## What the audit found

### Type (the main problem)

1. **Four voices, no roles.** Condensed display caps, the body sans, a
   monospace and the SVG wordmark were all used for the same kinds of job.
   The monospace did small labels, kickers, the three title links, the
   leaderboard table and the footer, so plain words read like code.
2. **No scale.** Sizes on the menus and HUD were 0.52, 0.6, 0.66, 0.68, 0.7,
   0.72, 0.78, 0.85, 0.86, 0.88, 0.9, 0.95, 1.08, 1.15, 1.25, 1.45, 1.5 and
   1.9 rem: eighteen sizes for about seven jobs. Neighbours such as 0.85 and
   0.88 can't carry different meanings.
3. **Labels too small to read.** Kickers, the picker heading, HUD labels and
   the title links sat at 9.6 to 11.5 px in wide-tracked monospace caps, some
   in the muted colour on the wood grain (about 3.5:1).
4. **A label over every heading.** "A daily two-minute run in the Deep",
   "The run waits", "Run over", "Two minutes, one lantern": small caps lines
   that repeat the heading or the tagline. Both skills name this as the
   commonest sign of a generated page.
5. **Body below the floor.** Body text was 15 px on dark wood; light text on
   dark needs a little more size, leading and weight, not less.
6. **Ragged lines.** Headings and paragraphs had no balanced wrapping, so
   lines ended on one word ("in 12 h 2 / min.").

### Screens

- **Title:** seven things compete (kicker, wordmark, tagline, picker label,
  nine tiles, three plates, a lit day line, three bordered links, a footer
  with a chain address). Play leads, but the second level is crowded and the
  footer shows a developer's line to players.
- **How to play:** one long list of long sentences, no pictures, kit
  explained in a paragraph, points as one run-on line. It overflowed an
  800 px tall screen.
- **Settings:** clear, but labels and the giant title fight, and nothing
  says what "Quality: Low" or "Reduce flashes" change.
- **Leaderboard:** the error read "Couldn't read the leaderboard: Failed to
  fetch", the browser's own words.
- **Pause and side cards:** the board behind was barely dimmed, so the card
  floated over a bright, busy scene.
- **HUD:** eleven blocks with tiny labels; reach "2/6" and the crew dots are
  never explained.
- **Phone:** six of nine Knockers are off screen with no sign the row
  scrolls; the HUD's labels drop to 8 px.

### Learning the game

Nothing teaches the game in play. A first run drops a new player onto the
board; the rules live behind How to play as a wall of text.

### What works

The oak-and-brass cards, the brass Play plate, the 3D portraits and the
wordmark give the menus a real world. Focus rings, reduced motion and
keyboard paths already work. Those stay.

## The type system

Two families, each with one job, plus keycaps:

| Role | Family | Size / line | Weight, case, tracking |
| --- | --- | --- | --- |
| Display: card titles | condensed display | 32 / 1.05 | 800, caps, 0.02em |
| Display: section | condensed display | 20 / 1.15 | 800, caps, 0.04em |
| Display: names, plates | condensed display | 18 / 1.1 | 800, caps, 0.03em |
| Label: HUD and small titles | condensed display | 12 / 1 | 700, caps, 0.12em |
| Body | system sans | 16 / 1.55 | 400, sentence case |
| Body small: hints, notes | system sans | 14 / 1.45 | 400 |
| Caption: credits, cap numbers | system sans | 12 / 1.4 | 500 |
| Numbers: HUD, score | condensed display | 24 / 1, score 64 to 96 | 800, tabular |
| Keys | monospace | 0.82em | 600, only inside key caps |

- The scale steps by about 1.25 (12, 14, 16, 20, 24, 32), so neighbouring
  roles always differ by size and by weight or case.
- Display text is always caps and condensed, like the wordmark; body text is
  always sentence case. That one rule tells a player what is a name and what
  is an explanation.
- Colours: full ink for headings and body, a secondary ink for supporting
  lines (at least 7:1 on the wood), and the muted ink only for captions.
  Ore is the one accent.
- Body measure is held to about 60 characters; headings wrap balanced and
  paragraphs wrap "pretty", so no line ends on one word.
- Monospace appears only in key caps and the realm address, which really is
  code.

The roles are CSS variables at the top of `client/type.css`
(`--t-title`, `--t-section`, `--t-name`, `--t-label`, `--t-body`,
`--t-small`, `--t-caption`, `--t-number`).

## Teaching the game

- **Tips:** every title option, every setting and every HUD block has a
  short tip. On a mouse it shows on hover or focus; on a phone, tapping a
  HUD block shows it for a moment. Each tip is a small oak plate with a
  brass arrow pointing at what it explains.
- **First-run guide:** the first day or practice run opens with five short
  steps (walk, set a charge, your lantern, kit, the cave-in and points),
  each pointing at the key, the pad button or the HUD block it explains.
  The run waits while it shows; Skip ends it at once. It shows once per
  device, and How to play and Settings can show it again.
- **How to play** is now six short plates with pictures of the game's own
  charge and kit, and points as a small table.
