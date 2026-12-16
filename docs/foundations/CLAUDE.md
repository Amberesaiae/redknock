# docs/foundations/

The engineering contract for Redknock: architecture, rules spec, replay format, realm API, client, tokens, testing, conventions and decision records. Rules: [../../CLAUDE.md](../../CLAUDE.md). Plan: [../build-plan.md](../build-plan.md). Scorecard: `docs/scorecard.md` (kept in the private repo).

## Rules here

- Code follows these pages. A change to behaviour changes the page in the same commit.
- A new choice that is hard to undo gets a decision record in decisions/, numbered, never renumbered. To reverse one, write a new record that supersedes it.
- Numbers are exact: ticks, whole numbers, byte limits. No "about" in the rules spec.
- Mark any Gno fact not checked with the Gno tools as **unverified**.
- Keep the rules spec and engine/ in step: constant names here match the Go names.
