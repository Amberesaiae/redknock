# 2. The rules package

The rules are one Go package, `engine/`, copied to Gno as `gno/p/NAMESPACE/redknock/engine/v0`. Everything that decides an outcome lives here and nowhere else (**P-core**, **P-authority**). This page is the contract: the engine code, its tests and its constant names follow it exactly. Canon and feel are in [../what-makes-redknock.md](../what-makes-redknock.md); this page turns them into numbers.

Rules version: **4**. Version 4 (15 Dec): pace chosen by simulation (10 ticks a square, fuse 60 kept; 2.2), the knock runs one square per tick as flame fronts with (placed, id) burst order and first-owner knock credit, flames age before bursts so a lit square damages for exactly `FlameTicks`, one nearest-square rule for placement and damage alike, a cave-in that warns for 40 ticks, holds the spawns back to the end of the outer ring, knocks one flame and scrambles a gnome out instead of putting it straight out, and leaves the centre standing, seed-varying breakable/barrel counts with kit drops inside the caps, kit at cap left on the floor, and dizzy at half pace for 50 ticks (2.3, 2.5). Version 3 (15 Dec): cornering (buffered perpendicular turn, cut at the centre), following into a vacated trailing square, shoulder-past instead of head-on deadlock, and the placement square flipping ahead at halfway (2.5 phases 2–3; decision 0011 amended). Version 2 (15 Dec): rival-crew bot targeting, boxed least-bad escape, and anti-farm scoring caps (2.9, 2.10). Any change to a number or an order on this page that changes a score is a new rules version (see [03-replay-format.md](03-replay-format.md#36-versions)).

## 2.1 What the engine is

```mermaid
flowchart LR
    seed["seed (uint32)"] --> New["New(seed)"]
    New --> G["Game state<br/>fixed-size arrays only"]
    inp["one input symbol<br/>per tick"] --> Step["Step(input)"]
    G --> Step --> G
    G --> out["Score() Tick() Done()<br/>Hash() Snapshot()"]
```

`New(seed)` builds the day's mine. `Step(input)` advances exactly one tick. Nothing else changes the state. The engine has no clock, no I/O, no goroutines, no maps, no floats and no imports, so the same seed and the same inputs give the same bytes in Go, in WebAssembly and in Gno.

## 2.2 Constants

Every number has a name, a reason and a safe range (method rule: no hard-coded numbers without a reason). Go names are exactly the names in the first column.

| Name | Value | Reason | Safe range |
|---|---|---|---|
| `RulesVersion` | 4 | Stored with every run (**P-schema**) | grows by 1 per scoring change |
| `W`, `H` | 13, 11 | The canon mine; odd sizes give the pillar grid | fixed for version 4 |
| `TPS` | 20 | Ticks per second. Smooth enough with interpolation, half the replay cost of 40 | 10 to 30 |
| `RunTicks` | 2400 | Two minutes. Bounds replay gas | 1200 to 2400 |
| `Sub` | 20 | Sub-steps per square, so movement is whole numbers | divisible by `Speed`, `KickSpeed` and `DizzySpeed` |
| `Speed` | 2 | Sub-steps per tick; 10 ticks per square (2 squares a second), chosen by simulation below | 1 to 4 |
| `KickSpeed` | 4 | A kicked charge slides one square in 5 ticks, twice gnome pace | > `Speed` |
| `FuseTicks` | 60 | Three seconds, the canon fuse; six squares of travel at version-4 pace | 40 to 80 |
| `FlameTicks` | 10 | Exactly how many damage phases a lit square knocks in | 6 to 14 |
| `DizzyTicks` | 50 | Knocked silly: half pace, can't place, can't be knocked | 20 to 60 |
| `DizzySpeed` | 1 | Sub-steps per tick while dizzy; 20 ticks per square | < `Speed` |
| `StartFlames` | 3 | Three lantern flames | 1 to 5 |
| `StartCharges`, `MaxCharges` | 1, 5 | Charges a gnome can have lit at once | |
| `StartReach`, `MaxReach` | 2, 6 | Squares a knock runs from the charge | |
| `BreakableMin`, `BreakableMax` | 32, 40 | Breakables per mine, drawn by seed from the 67 eligible squares | 24 to 48 |
| `MaxFronts` | 128 | Pending flame-front arms (4 a burst); past that an arm runs at once rather than being dropped | at least 4 × `MaxCharges4` |
| `KitSatchelMin/Max`, `KitHornMin/Max`, `KitBootsMin/Max` | 3–4, 3–4, 2–3 | Kit drops per mine, drawn by seed; never more satchels or horns than one gnome can hold past its start (+4, +4). Barrels = the three draws summed (8–11) | maxima = caps |
| `OreOneIn` | 5 | About one soft rock in five holds emberstone | 3 to 8 |
| `CaveInStart` | 1930 | The Deep wakes with 23.5 seconds left; first fill at tick 1970 | `RunTicks` − 600 to `RunTicks` − 200 |
| `CaveInEvery` | 6 | One more square starts trembling every 6 ticks; the last of 72 fills at tick 2396 | 4 to 12 |
| `CaveInWarn` | 40 | A square trembles for 2 seconds (four squares of travel) before it fills | 20 to 60 |
| `Bots` | 3 | Three rival gnomes | 0 to 3 |
| `BotThinkEvery` | 4 | Bots decide every 4 ticks, staggered. Cuts replay cost by about 4 | 1 to 6 |
| `MaxCharges4` | 20 | Charge slots: 4 gnomes × `MaxCharges` | fixed |

Scores are in [2.10](#210-scoring).

**Pace, chosen by simulation (version 4).** Canon is 16 steps a square at 20 ticks a second (1.25 squares a second); version 3 ran 6 ticks a square (3.3 a second), so a 60-tick fuse was 10 squares of travel and hits were trap-only. Candidates were simulated over the same 200 Daily-Mine seeds as the balance probe (`RK_BALANCE=1 go test ./engine -run TestBalanceProbe200`), first as constants alone on version-3 rules, then under the full version-4 rules. Fuse stayed at the settled canon 60 in the chosen set: at 10 ticks a square that is 6 squares of travel, at least four squares plus reaction time to escape a reach-2 knock. Rejected: fuse 50 (random player died sooner, median 234 ticks, self-knocks up) and fuse 70 (random +32 ticks but breaks the settled 60 and drops autopilot score and pressure).

| Pace (ticks/square) | Autopilot median score | Autopilot ends time/out/last | Bot outs | Idle median end | Random median end | Verdict |
|---|---|---|---|---|---|---|
| 6 (v3) | 2280 | 137/24/39 | 364/600 | 1862, out 200/200 | 273 | 2.7× canon; fuse = 10 squares |
| 8 | 1860 | 70/4/126 | 517/600 | 1746, out 188/200 | 288 | rejected: bot self-knocks 950 in 200 games (the bots' danger map does not price flame fronts yet), so the last-stands are suicide, not play; revisit once bots price fronts |
| **10 (chosen)** | **1725** | **162/13/25** | **296/600** | **2163, out 195/200** | **287** | integer-clean (`Sub` 20, `Speed` 2, `KickSpeed` 4, `DizzySpeed` 1); idle still forced out, rounds end by time and last stand, random survival up |
| 12 | 1205 | 164/34/2 | 173/600 | 2163, out 198/200 | 267 | rejected: autopilot score and bot outs collapse, self-knocks up, too slow for a 2-minute round |
| 16 (canon) | — | — | — | — | — | not simulated as a candidate: at 1.25 squares a second a gnome crosses the 11-wide mine in most of the round's action; the 12-tick row already shows the direction |

Dizzy length was part of the same sweep: 50 ticks (from 40) lifted the random player's median survival from 268 to 287 ticks at the chosen pace with autopilot score unchanged, because the no-placing window after a knock is what protects a first-time player from immediately setting off the next charge under their own feet. The penalty is real: half pace and no placing for 2.5 seconds.

## 2.3 The mine

```mermaid
flowchart TD
    S["seed"] --> B["board stream<br/>xorshift32(Split(seed,1))"]
    B --> E["eligible squares<br/>interior, not pillar, not spawn-safe<br/>row-major order"]
    E --> F["counts drawn first, in order:<br/>breakables 32–40, satchel 3–4,<br/>horn 3–4, boots 2–3"]
    F --> F2["partial Fisher-Yates:<br/>first N = breakables;<br/>shuffle again, first 8–11 = barrels"]
    F2 --> K["barrels in that order get kit:<br/>satchels, then horns, then boots"]
    F2 --> O["each soft rock, row-major:<br/>ore if Intn(5) == 0"]
```

- Squares are numbered `i = y*W + x`. The border ring (`x == 0`, `y == 0`, `x == W−1`, `y == H−1`) is **wall**. Squares where both `x` and `y` are even are **pillars** (20 of them). Walls and pillars never break.
- Spawns: player (gnome 0) at (1,1); bots at (11,1), (1,9), (11,9). Each spawn and its two open neighbours are **spawn-safe** and never get a breakable. That leaves 67 eligible squares. The counts are drawn from the board stream first, in the order breakables (32–40), satchels (3–4), horns (3–4), boots (2–3), so no two seeds are forced to the same 36 breakables and 14 barrels, and kit drops never exceed what one gnome can hold past its start (+4 charges, +4 reach): a full gnome leaves kit on the floor (phase 9) instead of eating the mine's whole supply. Barrels are the kit draws summed (8–11), one barrel per piece of kit; the rest of the breakables are soft rock.
- Kit is hidden inside barrels. It appears on the floor when the flame that cracked its barrel goes out. Soft rock may hold ore, which is scored when the rock cracks.
- The zone of the day (`Split(seed,3) % 5`) changes only the look. Zone twists from the build plan are a later rules version.

## 2.4 State

```mermaid
classDiagram
    class Game {
      tick int
      cells [143]uint8  "floor, wall, pillar, rock, ore rock, barrel, cracking, filled"
      kit [143]uint8    "none, satchel, horn, boots (floor or hidden)"
      flame [143]uint8  "ticks left lit"
      flameOwner [143]int8
      gnomes [4]Gnome
      charges [20]Charge
      fronts [128]Front
      nextID int
      caveIdx int
      score int
      ended uint8
      rngBoard uint32
      rngBots uint32
      botIntent [4]uint8
    }
    class Gnome {
      px, py int  "position in sub-steps"
      dir uint8   "current step direction, 0 = standing"
      turn uint8  "buffered perpendicular turn, 0 = none"
      flames int
      dizzy int
      charges, reach int
      boots bool
      out bool
    }
    class Charge {
      live bool
      x, y int  "sub-steps"
      fuse int
      owner, reach int
      slide uint8
      placed int "tick placed"
      id int
    }
    class Front {
      live bool
      s int  "last square lit"
      dir uint8
      left int  "squares still to light"
      owner, placed, id int  "of the charge that burst"
    }
    Game "1" *-- "4" Gnome
    Game "1" *-- "20" Charge
    Game "1" *-- "128" Front
```

All state is fixed-size arrays, so the hash is cheap, there is no allocation per tick, and Gno stores no growing objects.

## 2.5 One tick

`Step(input)` runs these phases in this order, every tick. The order is part of the rules: changing it is a new rules version.

```mermaid
flowchart TD
    A["1 Inputs<br/>player: decode symbol<br/>bots: think if (tick + i) % 4 == 0, else keep intent"] --> B
    B["2 Placement<br/>in gnome order 0..3"] --> C
    C["3 Movement<br/>all intents resolved together<br/>from the pre-tick snapshot"] --> D
    D["4 Slides<br/>kicked charges move"] --> E
    E["5 Flames age<br/>cracked squares open; kit appears"] --> F
    F["6 Fuses, fronts and bursts<br/>fuse−1; fronts run one square;<br/>due charges burst in (placed, id) order"] --> G
    G["7 Damage<br/>lit squares knock gnomes"] --> H
    H["8 Cave-in<br/>tremble and fill"] --> I
    I["9 Pickups"] --> J
    J["10 Score and end checks<br/>tick + 1"]
```

### Phase 1: inputs

An input symbol is a byte 0 to 9: `dir + 5 × place`, where `dir` is 0 none, 1 up, 2 right, 3 down, 4 left, and `place` is 0 or 1. Up means `y − 1`. The player's symbol comes from the tape. A bot's symbol is its held intent, recomputed only on its thinking ticks (2.9).

### Phase 2: placement

In gnome order 0, 1, 2, 3: a gnome that asked to place, is not out, is not dizzy, has fewer live charges than its `charges`, and has no charge on its placement square, places one. Its **placement square** is its **current square**: the square whose centre is nearest its position, with exactly halfway counting as the square it is entering. One nearest-square rule serves every phase — placement, damage, cave-in, a sliding charge chaining — so a charge set mid-step never appears behind a gnome that has crossed the midpoint, and never on a square the gnome does not count as standing on; a flame likewise knocks only a gnome that counts as standing in it, at the same offset. The charge gets `fuse = FuseTicks`, the gnome's current `reach`, `placed = tick` and the next charge id.

### Phase 3: movement

A gnome moves square to square. When it stands on a square centre and its input direction is not 0, it tries to start a step to the neighbour. Once started, a step moves `Speed` sub-steps a tick until the next centre (`DizzySpeed` while dizzy, capped at the centre so a speed change mid-step never steps over it). Reversing mid-step is allowed and immediate, unless the square behind is claimed by another gnome (a follower that started into it once vacated) — reversing then would stack both gnomes on that centre, so the gnome finishes its step instead.

**Cornering.** A perpendicular input mid-step is buffered (`turn`) instead of ignored. On the tick the step would reach the centre, the gnome cuts the corner: it reaches the centre and starts the perpendicular step in the same tick, if that square can be entered. Input straight ahead cancels a buffered turn, no input keeps it (so a tap mid-step still turns), a newer perpendicular input replaces it, and a turn that cannot be taken at the centre is dropped there — it never fires later. A corner cut never kicks a charge; a held input kicks on the next tick as usual.

**Claims.** In the snapshot taken before this phase, a gnome claims the square it stands on; mid-step it claims the square it is heading into and, for the first half of the step, the square it is leaving. Past halfway the leaving square is vacated, so a follower can start into it just past the leader's halfway tick instead of waiting out a full square of dead gap. Spans may therefore overlap mid-step (following, a conga line, shouldering past); two gnomes never stand on one square.

A step **can start** only if the target square is floor (not wall, pillar, rock, barrel, cracking or filled), holds no charge, and no other gnome claims it in the snapshot — with one exception: two gnomes stepping into each other's squares **shoulder past** each other instead of deadlocking head-on, provided neither square holds a charge. Then, among all gnomes that want to start this tick, any two aiming at the same square are both blocked, and a shoulder-past whose partner is blocked is blocked too. Nobody wins by being earlier in the list.

**Kick.** A gnome with boots whose blocked target holds a charge kicks it instead: the charge starts sliding in that direction. The gnome stays.

Dizzy gnomes move at `DizzySpeed` (half pace) and cannot place (phase 2): knocked silly is a penalty, not full-speed invulnerability. Gnomes that are out never move.

### Phase 4: slides

Each sliding charge moves `KickSpeed` sub-steps. On reaching a square centre it stops if the next square is not floor, holds a charge, or holds a gnome.

### Phase 5: flames age

Every lit square counts down. When it reaches 0, a cracking square becomes floor and its hidden kit, if any, appears on it. Flames age **before** bursts (phase 6), so a square lit on tick T is lit for the damage phases of ticks T to T+`FlameTicks`−1: exactly `FlameTicks` ticks of damage, not one fewer.

### Phase 6: fuses, fronts and bursts

```mermaid
flowchart TD
    A["each live charge: fuse − 1;<br/>a charge on a lit square goes off"] --> B["pending fronts advance one square,<br/>in (placed, id, direction) order"]
    B --> C["due charges burst in (placed, id) order:<br/>light own square, arm 4 fronts"]
    C --> D{"front or burst lights<br/>a charge's square?"}
    D -- yes --> E["that charge bursts this tick too,<br/>picked by the same (placed, id) order;<br/>chain bonus if it is a rival's"]
    E --> C
    D -- no --> Z["done this tick;<br/>new fronts first light next tick"]
```

The knock runs **one square per tick outward**. A burst lights only its own square on the burst tick and arms four **fronts**, one per direction, each with `left = reach`. From the next tick each front lights one more square a tick, in (placed, id, direction up/right/down/left) order, until its reach is spent or something stops it: a wall, pillar or filled square stops it unlit; rock, ore or a barrel is lit, starts cracking, pays its crack (and ore) credit to the front's owner, and stops it; a cracking square is lit again with no new credit and stops it; floor is lit, its floor kit burns, and the front runs on. Reach is therefore time as well as distance: a square at distance k first burns k ticks after the burst, and a gnome in the lane can see the front coming.

A live charge that rests on, or slides into, a lit square goes off this tick, and so does a charge whose square a front or a burst lights this tick: its fuse is set to 0, it joins this tick's burst queue, and the chain bonus goes to the lighter, unless the charge is the lighter's own: chaining your own charge pays nothing (2.10). Charges bursting on one tick go in **(placed tick, id)** order — never compass order, never owner order — so which of two chained charges cracks a contested barrel is decided by placement, and each charge bursts at most once.

Lighting sets `flame = FlameTicks`. A square already burning keeps its **first** `flameOwner`: a later burst or front refreshes the flame but never steals the knock credit, so the gnome whose knock lit the square first is credited for a knock in it. Credit for a cracked square likewise goes to the first front that reaches it.

### Phase 7: damage

A gnome that is not out and not dizzy whose current square (the nearest square, phase 2) is lit loses one flame and becomes dizzy for `DizzyTicks`. At 0 flames it is out and leaves the board. The knock is credited to `flameOwner` of that square. Dizzy time counts down here for gnomes that were already dizzy.

### Phase 8: cave-in

The cave-in order is a spiral: the outer interior ring clockwise, then each ring inward, skipping pillars — with two protections. The four **spawn squares are held back to the end of the outer ring** (indices 32–35 of 72), so no gnome's home square is taken first: the first spawn trembles at tick 2122 and fills at 2162, not at the old 2020. And the seven **centre squares never fill**: the cave-in herds everyone into the middle, and a gnome still standing there when time runs out has survived the Deep, so a run can end by time instead of the ceiling always finishing everyone. Square `n` of the order trembles at tick `CaveInStart + n × CaveInEvery` and fills `CaveInWarn` (40) ticks later — two seconds, four squares of travel, of warning tremble. The last square fills at tick 2396, so the order reaches the centre ring before time and only the centre is left.

A filled square is permanent rock: a charge there is removed without bursting, kit there is lost, a flame front does not run out of it, and a gnome whose current square it is is **knocked silly, not put out**: it loses one flame (none if already dizzy), becomes dizzy, and scrambles to the nearest open floor square — preferring one that is neither burning nor about to fill, ties by direction order. It is put out only if that was its last flame or no open floor is left anywhere. The ceiling never takes a full lantern in one fill; an idle gnome is still forced out, by the warning it ignored, the scramble, and everything that follows, but never from full flames with no warning. A gnome or sliding charge whose step only touches the square (it is leaving it or heading into it, but its current square is the other one) is put back on its current square's centre and stops.

### Phase 9: pickups

A gnome standing on a square centre with kit on it picks it up: satchel `charges + 1` up to `MaxCharges`, horn `reach + 1` up to `MaxReach`, boots `boots = true`. Kit is not stacked, and kit a gnome cannot use is **left on the floor**, never eaten: a satchel at `MaxCharges`, a horn at `MaxReach` and a second pair of boots all stay where they lie for a rival (a flame can still burn them, phase 6).

### Phase 10: score and end

Scores from this tick are added (2.10), then `tick + 1`. The run ends when the player is out, all bots are out, or `tick == RunTicks`. If the player and the last bot go out on the same tick, that is a shared last stand (2.10), not a plain loss. After the end, `Step` does nothing.

## 2.6 Gnome and charge lifecycles

The states of a gnome and of a charge are pages of their own: [lifecycles/gnome.md](lifecycles/gnome.md) and [lifecycles/charge.md](lifecycles/charge.md).

## 2.7 Random numbers and the seed

```mermaid
flowchart LR
    day["day number<br/>(block time, UTC)"] --> DS["DaySeed(day, salt)<br/>= FNV-1a 32 of salt + ':' + day"]
    salt["salt 'redknock/v1'<br/>(public constant)"] --> DS
    DS --> seed["seed"]
    seed --> S1["Split(seed, 1)<br/>board stream"]
    seed --> S2["Split(seed, 2)<br/>bot stream"]
    seed --> S3["Split(seed, 3)<br/>zone (look only)"]
    S1 --> mine["the mine"]
    S2 --> bots["bot choices"]
```

- **xorshift32:** `x ^= x << 13; x ^= x >> 17; x ^= x << 5`. A state of 0 is replaced by `0x9E3779B9` before use, because 0 is a fixed point.
- **Intn(n):** `uint32((uint64(next()) * uint64(n)) >> 32)`. Multiply-shift, no modulo, the same in every language that has 64-bit unsigned integers.
- **Split(seed, k):** FNV-1a 32 over the 8 bytes of `seed` and `k`, little-endian. Separate streams mean that a change to bot logic never moves a barrel.
- **FNV-1a 32:** offset `2166136261`, prime `16777619`, over bytes.

The seed is public on purpose. Everyone plays the same mine that day, like a daily puzzle. See decision [0002](decisions/0002-public-day-seed.md).

## 2.8 Determinism rules for engine code

These keep the three builds (Go, WebAssembly, Gno) identical. `scripts/check.sh` enforces the first five by searching the source.

1. **No imports** in `engine/`. Number formatting and sorting are hand-written. (Gno's standard library differs from Go's; importing nothing removes the question.)
2. **No maps, goroutines, channels, `select`, `defer`, floats, `unsafe` or reflection.** Maps iterate in random order in Go; floats can differ across platforms.
3. **No package-level `var`.** Only `const` and functions. Tables are functions returning arrays. (A `/p/` package in Gno should hold no changing state.)
4. **Fixed-size arrays** for all state. No `append` in `Step`.
5. **Unsigned arithmetic only for hashing and random numbers** (`uint32`, `uint64`). Wraparound of signed integers is avoided everywhere. Gno's overflow behaviour is **unverified**, so the parity test checks it.
6. **Every loop is bounded** by a constant: squares, gnomes, charge slots, queue length (at most `MaxCharges4`), breadth-first search (at most 99 squares).
7. **Ties break by a fixed order**: gnome index, then charge `placed` tick, then charge id, then direction order up, right, down, left. Bursts and fronts use (placed, id) and (placed, id, direction); owner never breaks a tie.

## 2.9 Bots

Each bot has a safety margin and an eagerness, tuned by simulation at the version-4 pace (10 ticks a square): every bot keeps a margin of 3 squares (30 ticks) on a path square's burn tick; bot 1 places next to rock always, bot 2 with chance 1 in 2, bot 3 with chance 1 in 3. A shot at a rival bot always fires, whatever the eagerness roll would say. A bot thinks on ticks where `(tick + index) % BotThinkEvery == 0` and holds its intent between; the place wish lasts one tick, the held direction until the next think.

**Rival crews.** Every other gnome still in is a rival, bots included: the crews fight each other, not only the player. A bot hunts one rival target: the nearest rival by Manhattan distance, where a rival with grown reach or satchel counts as nearer (reach above `StartReach` counts 6 a point, charges above `StartCharges` count 3 a point, against 4 a square of distance), a rival down to fewer flames counts as nearer, and the player counts as ten squares farther than they are — the crews settle their own grudges first, and turn on the player only when the player is close with no rival crew near, or outlasts them. Ties break by gnome index. (Measured: at four squares the crews focus an idle player down early and barely fight each other; at ten they fight, and the cave-in still forces the idle player out.)

**Danger map.** Ticks until each square burns or fills, safe = 65535, priced by arrival, fronts included: a charge bursting in f ticks lights its own square in f ticks and a square k out along an arm in f+k, because the front runs one square a tick (phase 6). A front already in flight lights its next square in 1 tick, the one after in 2, and so on until something stops it. A charge a front reaches — a pending front, or another charge's front along a chain — bursts on the tick it is reached, so a chain adds the front's travel to the burst time; a resting charge on a lit square bursts this tick. Cave-in squares are priced at their actual fill tick from the cave schedule once the fill is within the horizon (`CaveInWarn + CaveInEvery` ticks, beyond the tremble warning); the schedule holds the spawns back to the end of the outer ring (phase 8), so a spawn square is priced at its held fill tick, not its spiral place. A sliding charge is priced at the square it will have reached when its fuse runs out, stopping where a solid square stops the slide; gnomes or charges that might stop it sooner, and a chain that sets it off early on its path, are not predicted. The snapshot's danger block is this same map, so the player's warning glow never disagrees with what the bots read.

```mermaid
flowchart TD
    T["bot thinks"] --> DM["danger map:<br/>ticks until each square burns or fills<br/>(lit = 0; fronts priced at arrival;<br/>chains add the front's travel;<br/>cave squares at their fill tick;<br/>safe = 65535)"]
    DM --> IN{"own square in danger?"}
    IN -- yes --> ESC["breadth-first search over walkable squares;<br/>a path square is usable if it stays unburnt<br/>until halfway out of it, plus margin × 10;<br/>head for the nearest safe square"]
    ESC -- "no safe square reachable" --> LB["least-bad step: the walkable neighbour<br/>that knocks latest, counting a flame<br/>that goes out before entry as safe"]
    IN -- no --> CAN{"next to a breakable or the rival target in line,<br/>a charge free, and an escape exists<br/>after placing?"}
    CAN -- "rival bot in line, or Intn(eagerness) == 0" --> PL["place"]
    CAN -- "yes, roll failed" --> GO
    CAN -- no --> GO["move toward the nearest of:<br/>floor kit or a square next to a breakable;<br/>a square in line with, or within three steps of,<br/>the rival target only if nothing better<br/>is within two steps"]
```

- A planned path never crosses a square that another gnome stands on or is stepping into, or one that holds a charge, and a bot never starts a step into a square a gnome is leaving (the leader may reverse into it on the same tick); a trailing square may be planned through as a later step of a path, which is following. A goal search also yields a square another bot standing on a centre intends to step into: two gnomes aiming at one square are both blocked (phase 3), so planning through it can deadlock both; an escape search yields only when its first step is contested and another way out exists.
- Going somewhere never means stepping into a blast: a goal path crosses only squares that never burn, and a goal square itself must never burn. Only escaping crosses squares that will burn, and a path square there must stay unburnt until halfway through the step out of it (a square is the gnome's from halfway in to halfway out), plus the bot's margin.
- Boxed in with no safe square reachable, a bot takes the least-bad step instead of standing still: the walkable neighbour that knocks latest, where a burning neighbour whose flame goes out before the bot's square becomes it counts as nearly safe. Staying put is an option; a move wins ties; ties between moves break up, right, down, left.
- On a good placing square with a way out, a failed eagerness roll moves on toward the next goal instead of camping on the spot rolling again. Mid-step, a bot plans from the square it is entering: it buffers the corner turn, stops on a placing square, places on the move once past halfway into one when the roll succeeds (the placement square is the square being entered, phase 2), and reverses at once only when the square ahead burns before it arrives and the square behind is safer — reversing for any other reason would make it dither.
- A booted bot kicks on purpose. Attack: the kicked blast lights a rival, never the kicker, and the kicker's square is safe afterwards with chains priced — any fuse counts, because a kicked charge landing in a rival's space forces it to move and seals a lane even when it has time to stroll off; its own charge already cracking rock or covering the hunted rival is not kicked away for a merely incidental rival. Defensive: boxed in, a kick that moves the blast so the bot knocks later, with an escape afterwards, beats the least-bad step. A kick that cannot move the charge, or whose charge square another gnome claims, is never picked.

The search and the danger map are bounded by the 99 interior squares. Bots read only the state, never the player's future inputs, so a replay of the same tape makes the same bot moves.

**Balance at pace 10 (200 Daily-Mine seeds, `RK_BALANCE=1 go test ./engine -run TestBalanceProbe200`).** Front and cave pricing with the margins, eagerness, ten-square player penalty, three-step hunt and any-fuse attack kicks above: autopilot median score 1665, bot outs 271/600, bot self-knocks 131, cross-bot knocks 442 (358 against an idle player), last-stand endings 11/200, never-places median 600, idle player out 199/200. Before this tuning (front-blind map, old personalities) the same probe gave score 1190, outs 222, self-knocks 341, cross-bot 171 idle, last-stand 7. Pricing fronts alone cut self-knocks to 144 but left the crews too safe to fight (outs 125, cross-bot 117 idle); the aggression tuning is what restored the fighting without the suicides.

**Autopilot.** `Autopilot(r)` runs the same reasoning for the player, bolder (margin 1) and always placing, with its random draws taken from `r` and the tick. It changes no state and is not a rule: the realm never calls it. The client uses it for its demo, and `cmd/rk` uses it for golden replays that reach every ending.

## 2.10 Scoring

Only the player's score is kept. Knocks and emberstone dominate: the end-of-run bonuses are capped low enough that hiding, or standing still while the bots knock each other out, cannot approach an active run's score. Hiding to the end with every flame pays 700, under two knocks.

| Event | Points | Name |
|---|---|---|
| Player's flame cracks a rock or barrel | 10 | `PtsCrack` |
| That rock held ore | +25 | `PtsOre` |
| Player's flame knocks a rival | 500 | `PtsKnock` |
| Player's flame sets off a rival's charge (never the player's own) | 50 | `PtsChain` |
| Player alive at `RunTicks` | 400 | `PtsSurvive` |
| Player alive when all bots are out | 300 + 2 × ticks left, time part capped at 600 | `PtsLastStand`, `PtsLastStandTimeCap` |
| Player and last bot out on the same tick | 300 flat, no time or flame part | `PtsLastStand` |
| Each flame the player has at the end (alive) | 100 | `PtsFlame` |

## 2.11 The engine's API

```go
package engine

const RulesVersion = 4

func DaySeed(day int, salt string) uint32
func Split(seed, k uint32) uint32
func Zone(seed uint32) int           // 0..4, look only
func CaveTrembleTick(n int) int
func New(seed uint32) *Game
func (g *Game) Step(in int)          // in = 0..9; anything else is "no input"
func (g *Game) Done() bool
func (g *Game) Tick() int
func (g *Game) Score() int
func (g *Game) EndReason() int       // 0 running, 1 time, 2 player out, 3 last standing
func (g *Game) Hash() uint32         // FNV-1a 32 of the canonical state bytes
func (g *Game) Snapshot(dst []int32) // fills dst for the client; layout in 05-client.md
func (g *Game) Autopilot(r uint32) int // a suggested player input; reads only

func EncodeTape(in []int) string
func DecodeTape(s string, dst []int) (int, error)
func Replay(seed uint32, tape string) (Result, error)

type Result struct{ Score, Ticks, EndReason int; Hash uint32 }
type Error int                         // codes 1..5, see 03-replay-format.md; Code() returns the number
```

`Hash()` covers every field in 2.4 in declaration order, each value (bytes and booleans included) written as 4 bytes little-endian. It is the fingerprint the parity tests compare after every tick ([07-testing.md](07-testing.md)).

## 2.12 Open questions (decided when tested)

| Question | Default until tested | Who decides |
|---|---|---|
| Does a full 2,400-tick replay with three bots fit Gno's gas limits? | Yes under Gno's default 3 billion gas block: 2.1 to 2.5 billion gas measured in `gno test` on 14 Dec, after making the bot code cheaper without changing a result. A live testnet's limit is **unverified** | Gas measurement, [07-testing.md](07-testing.md#77-what-only-gno-can-confirm) |
| Does Gno wrap `uint32` multiplication like Go? | Yes: all 14 goldens replay to Go's hash in Gno (14 Dec) | Gno parity test |
| Is a full board shuffle too slow in Gno? | No: a 267-tick golden, board building included, costs 0.25 billion gas (14 Dec) | Gas measurement |
