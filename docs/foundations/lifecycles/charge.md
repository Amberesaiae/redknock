# Lifecycle: a knock charge

| | |
|---|---|
| Entity | `Charge` in `Game.charges[0..19]` |
| Where | `engine/` (planned `charge.go`) |
| Engine | rules package, pure |

```mermaid
stateDiagram-v2
    [*] --> Fusing: placed (phase 2)
    Fusing --> Sliding: kicked by a gnome with boots (phase 3)
    Sliding --> Fusing: stops at a centre before a blocker (phase 4)
    Fusing --> Bursting: fuse reaches 0, or lit by a front or burst (phase 6)
    Sliding --> Bursting: same
    Fusing --> Gone: its square fills (phase 8, no burst)
    Sliding --> Gone: same
    Bursting --> Gone: flames drawn, slot freed (same tick)
    Gone --> [*]
```

## Transitions

| id | from | to | trigger | guard | spec |
|---|---|---|---|---|---|
| C1 | (slot free) | Fusing | phase 2 | owner alive, not dizzy, live charges < `charges`, no charge on the square | [02 phase 2](../02-rules-spec.md#phase-2-placement) |
| C2 | Fusing | Sliding | phase 3 | kicker has boots and was blocked by this charge | [02 phase 3](../02-rules-spec.md#phase-3-movement) |
| C3 | Sliding | Fusing | phase 4 | at a centre and the next square is blocked | [02 phase 4](../02-rules-spec.md#phase-4-slides) |
| C4 | Fusing or Sliding | Bursting | phase 6 | fuse ≤ 0 or reached by a front or burst | [02 phase 6](../02-rules-spec.md#phase-6-fuses-fronts-and-bursts) |
| C5 | Fusing or Sliding | Gone | phase 8 | its square fills | [02 phase 8](../02-rules-spec.md#phase-8-cave-in) |

## Effects of a burst

| writes | score (player only) | order |
|---|---|---|
| `flame` on its own square at once, then one square a tick per front arm; `flameOwner` only where the square was dark (first owner keeps credit); cracking squares; burnt floor kit; other charges' fuse set to 0 | `PtsCrack`, `PtsOre`, `PtsChain` to the owner if it is the player | bursts in (placed, id) order, fronts in (placed, id, direction); first front to reach a square gets its crack credit |

## Operations

| bound | value |
|---|---|
| Live charges at once | at most `MaxCharges4` = 20 slots |
| Bursts per tick | at most 20 (each charge bursts once) |
| Squares lit per burst | at most 1 + 4 × `MaxReach` = 25, over `MaxReach` ticks |
| Pending front arms | at most `MaxFronts` = 128 |

All rows UNVERIFIED until tests exist.
