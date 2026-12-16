# Lifecycle: a gnome in a match

| | |
|---|---|
| Entity | `Gnome` in `Game.gnomes[0..3]` (0 is the player) |
| Where | `engine/` (planned `move.go`, `damage.go`, `cavein.go`) |
| Engine | rules package, pure |

```mermaid
stateDiagram-v2
    [*] --> Standing: New(seed), at spawn
    Standing --> Stepping: direction held, target free
    Stepping --> Standing: reaches the next centre
    Stepping --> Stepping: reverse mid-step
    Standing --> Dizzy: on a lit square (flames − 1 > 0)
    Stepping --> Dizzy: on a lit square (flames − 1 > 0)
    Dizzy --> Standing: DizzyTicks pass
    Standing --> Out: last flame lost
    Stepping --> Out: last flame lost
    Standing --> Dizzy: square fills (flames − 1 > 0, scrambles out)
    Dizzy --> Dizzy: square fills (no second flame, still scrambles)
    Out --> [*]
```

Dizzy is a flag on top of standing or stepping: a dizzy gnome moves at `DizzySpeed` (half pace), cannot place and cannot be knocked. A cave-in fill knocks one flame and scrambles the gnome to open floor; it puts a gnome out only on its last flame or when no open floor is left.

## Transitions

| id | from | to | trigger | guard | spec |
|---|---|---|---|---|---|
| G1 | Standing | Stepping | phase 3 | target floor, no charge, no gnome in the snapshot, no clash, no swap | [02 phase 3](../02-rules-spec.md#phase-3-movement) |
| G2 | Stepping | Standing | phase 3 | position reaches a centre | same |
| G3 | any alive | Dizzy | phase 7 | not dizzy; current square lit; flames > 1 | [02 phase 7](../02-rules-spec.md#phase-7-damage) |
| G4 | Dizzy | not dizzy | phase 7 | dizzy counter reaches 0 | same |
| G5 | any alive | Out | phase 7 or 8 | last flame lost (phase 8 fill counts as one knock) | phases 7 and 8 |

## Effects

| id | state writes | score (player only) |
|---|---|---|
| G3, G5 by phase 7 | flames, dizzy, out | `PtsKnock` to the flame's owner if it is the player and the gnome is a rival |
| G5 for the player | `ended` | end checks in phase 10 |
| G5 for the last bot | `ended` | `PtsLastStand` |

All rows UNVERIFIED until the tests named in [07 §7.2](../07-testing.md#72-small-tests-for-the-rules) exist.
