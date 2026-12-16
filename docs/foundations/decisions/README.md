# Decision records

Each record follows the same four parts as Esaiae's backend-first-principles decisions (context, decision, alternatives rejected, consequences), plus what would make us change it. Records are numbered and never renumbered; to reverse one, write a new record that supersedes it and mark the old one **Superseded by NNNN** (**P-decide**).

| No. | Decision | Status |
|---|---|---|
| [0001](0001-go-source-of-truth.md) | One rules source in Go; the Gno package is generated from it | Accepted |
| [0002](0002-public-day-seed.md) | The day seed is public and the same for everyone | Accepted |
| [0003](0003-replay-on-chain.md) | The realm replays every run; the claimed score is only compared | Accepted |
| [0004](0004-standard-go-wasm.md) | The browser runs the rules built with the standard Go toolchain | Accepted |
| [0005](0005-no-stakes.md) | No money, bets, prizes or tokens in the game | Accepted |
| [0006](0006-bounded-storage.md) | Every stored list has a cap and an eviction rule | Accepted |
| [0007](0007-namespace-and-paths.md) | Namespace, package paths and private or public realm | **Open: Esaiae decides before the first deploy** |
| [0008](0008-adena-one-approval.md) | Adena, one approval per saved run, no session keys | Accepted, amended by 0013 |
| [0009](0009-threejs-vendored.md) | three.js, vendored and pinned, no bundler | Accepted |
| [0010](0010-render-page.md) | The Render page is a first-class screen | Accepted |
| [0011](0011-square-to-square-movement.md) | Gnomes move square to square, resolved together | Accepted, amended 2026-12-15 |
| [0012](0012-board-package.md) | Leaderboard and page logic live in a tested pure package | Accepted |
| [0013](0013-two-part-save.md) | A long run is saved in two parts, two approvals | Accepted |
