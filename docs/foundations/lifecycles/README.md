# Lifecycles

One page per thing that has states, in the shape of Esaiae's lifecycle template (backend-first-principles `templates/lifecycle.md`): states, transitions, effects, boundary, operations.

| Page | Thing | Lives in |
|---|---|---|
| [run.md](run.md) | A run, from the first tick to a recorded tape | client, then realm |
| [day-board.md](day-board.md) | One day's leaderboard | realm |
| [gnome.md](gnome.md) | A gnome during a match | rules |
| [charge.md](charge.md) | A knock charge | rules |

**Status words.** VERIFIED: a test or a doc page shows it. UNVERIFIED: designed, not yet shown. UNSEEN: not looked at. CONTRADICTION: two sources disagree. Today every row is UNVERIFIED because the code is not written yet; the evidence column cites the spec section, and becomes `file:line` plus a test name as code lands.
