# Submission plan: testnet, public repo, README and demo video

Date: 14 Dec 2026, refreshed 15 Dec 2026 · Owner of every gated step: **Esaiae**. Nothing here has been deployed, funded or made public. The game and realm are built (rules v2); the judges' README, licence, public-copy readiness and the [deploy runbook](deploy-runbook.md) are done, with `[fill after deploy]` slots where only a real deploy can supply the value.

## What the hackathon asks for (checked 14 Dec 2026)

The live DoraHacks page did not load on 14 Dec. A cached copy of it (from 4 Dec) and three listings that copy it (one checked 13 Dec) agree on this:

- Submissions close **18 December 2026, 01:00 UTC**. Judging runs 18 to 21 December; winners are told on 21 December.
- A live deployment on the Gno.land **testnet**, with its link.
- A **public** code repository with a genuine Gno component (our realm and packages).
- A README that says what the project does and how to use it, a **demo video** of it working, and a short description.
- Not eligible: mockups or concepts only, code that is not deployed, and duplicate or copied entries. A project name may not start with "Gno".

**Not confirmed:** the scorecard and build plan record a read of the live page on 13 Dec that added a GNOT screening closing **16 December, 01:00 UTC** and a mainnet deploy by 18 Dec. None of the copies read on 14 Dec mention either; the page may have changed after them. Until Esaiae or a later check sees the live page, plan as if the 16 Dec screening is real: testnet live by **15 Dec**.

## The three decisions (Esaiae's)

| Decision | Options | Lean |
|---|---|---|
| Realm path (decision [0007](foundations/decisions/0007-namespace-and-paths.md)) | 1. a registered user name, `gno.land/r/<name>/redknock`; 2. the deployer's `g1…` address | Option 1 on testnet: judges read the path. Registering a name on testnet costs only faucet coins. Fall back to option 2 if registration fails. Realm not marked private. |
| How the code goes public | A. flip this repo public; B. a new repo with one fresh commit made by `scripts/public-copy.sh` | **B.** This repo's history holds `docs/ELIGIBILITY-GNO.md` (personal data) since its first commits; deleting the file now leaves it in history. Going public cannot be undone. |
| Where the web client is hosted | GitHub Pages from the public repo, or another static host | GitHub Pages from the public repo: free, same place as the code. |

## Files that stay out of the public copy

`scripts/public-copy.sh` leaves these out and fails if one gets through. Change the list there and here together.

| File | Why |
|---|---|
| `docs/ELIGIBILITY-GNO.md` | Personal data. Must never be public, in any commit. |
| `docs/wii-screenshots/` | Screenshots of another company's game. |
| `docs/teardown/`, `docs/BOMBERMAN-ARCHITECTURE.md`, `docs/WII-BOMBERMAN-DEEP.md`, `docs/blast-systems-teardown.md`, `docs/3d-bomber-study.md` | Studies built around a named commercial game. Useful to us; in a public entry they invite a "copied" reading. |
| `docs/RED-KNOCK-REPORT.md`, `docs/CLAUDE-DOCS-CANON.md`, `docs/RED-KNOCK-DEEP.md`, `docs/ENGINE-SPEC.md`, `docs/deep-*.md`, `docs/fact-check-13-dec.md` | Research notes and drafts, several naming the same game; the foundations docs replace them. |
| `docs/DEFECTS-20261215.md` | **Excluded by decision (15 Dec).** The internal play-test defect register: honest-limits evidence, but an internal working record, partly superseded by fixes since it was written, and naming internal process. Publishing it as-is would misstate what is still broken. The limits that remain true are carried in the README's honest-limits section and the scorecard, which do go public. |

The script works from a git clone (copy taken from HEAD, or the working
tree with `--working-tree`) and from an exported tree with no `.git`
(working tree copied, build output removed), with the same exclusions
and checks either way. It fails if an excluded file gets through, if a
birthdate-like line appears, or if a markdown link points at an excluded
file. Plain mentions of an excluded file name are allowed where a file
must name it to do its job (the do-not-touch list, this table, the
script itself). It also prints, for a person to review before
publishing, files that still name another game or company (a ban in a
rules file is fine; a "-style" description in the README is not).

## Order of work to the deadline

Aim: steps 1 to 6 by 15 Dec. Steps marked **(E)** need Esaiae's hands or yes. The Gno toolchain could not be installed in the agent's workspace, so every chain step runs on Esaiae's computer.

1. **(E) First browser check** of the client on Esaiae's computer: `node scripts/serve.mjs`, open the page, play a round with the keyboard. Nothing else is worth much until this passes.
2. Fix what that check finds; keep `scripts/check.sh` green.
3. **(E) Decide** the three rows above.
4. Write the chosen namespace into the deploy copy with `scripts/prepare-deploy.sh` (see [deploy-runbook.md](deploy-runbook.md) step 2; committed sources keep the `namespace` token).
5. **(E) Testnet key and coins**: `gnokey add` a new key on Esaiae's computer (never in the repo), testnet faucet, register the user name if option 1.
6. **(E) Deploy** by the runbook: `gnokey maketx addpkg` engine, then board, then realm; smoke tests save a run, refuse a forged run, read the leaderboard back; record measured gas.
7. Point the client at the deployed realm (deploy copy's settings) and build `dist/` with `scripts/build-dist.sh`.
8. Fill the README's `[fill after deploy]` slots from real values only (client link, realm links, measured gas, screenshot). The judges' README itself is written.
9. **(E) Public**: make the fresh-history repo with `scripts/public-copy.sh`, review its report, push it, then turn on Pages for the client.
10. **(E) Record the demo video** (below) and submit on DoraHacks with the realm link, repo link, video and description. Submit a first version by 15 Dec (in case the 16 Dec screening is real) and update it before 18 Dec 01:00 UTC.
11. **(E) Mainnet**: the same deploy with the same key that deployed testnet (runbook step 7), with the organisers' GNOT if screening paid it.

## README for judges (written; fill after deploy)

`README.md` is the judges' front page: what it is, play locally with
verified commands, how the chain referees a run, run-it-yourself
(`scripts/check.sh`), honest limits (single-player against house bots;
the public daily seed makes the board a solver contest), credits and
licence. Remaining slots, each marked `[fill after deploy]`: client
link, testnet and mainnet realm paths and links, demo video, measured
gas, and one screenshot or GIF of a match. Fill them only from real
deploys; an unfilled slot is honest, an invented link is not.

Licence: `LICENSE` puts Redknock's original code and art under MIT,
keeps three.js under its own MIT licence in `client/vendor/three/`, and
notes that code published on Gno.land is additionally under the Gno
Network GPL with attribution. **Esaiae to confirm the licence choice
and copyright holder line before publishing** — it is prepared, not
settled law.

## Demo video (about 90 seconds, screen recording with voice or captions)

| Time | Shows |
|---|---|
| 0:00 to 0:10 | Title, the six gnomes on the lineup, one line on the idea |
| 0:10 to 0:40 | A round played with the keyboard: knock charges, a chain, a gnome knocked silly, the round won |
| 0:40 to 0:60 | Saving the run: one Adena approval, then the realm page on gnoweb showing the score |
| 0:60 to 0:75 | The realm refusing a forged run (the smoke test), shown on screen |
| 0:75 to 0:90 | The repo and the README, and what comes next |
