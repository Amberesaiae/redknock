# 0. Principles we build by

Redknock's foundations follow Esaiae's method, **backend-first-principles** ([repo](https://github.com/Amberesaiae/backend-first-principles), read at commit `8a0bcdc`, 13 Dec 2026). That method was written for web backends with databases. Redknock has no server of its own: its "backend" is a Gno realm on a blockchain, and its "database" is the realm's persisted state. So each principle below says what it means here, where it applies, and where it is **N/A, with the reason**, because the method says a skipped lens must say why ([method README](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/docs/method/README.md)).

Every other page in this folder cites these principles by their short name in bold, for example **P-boundary**.

## How the method maps onto a game on a chain

The method maps a system as **lifecycles** (one per stateful thing: its states, transitions, effects and boundary) and **atomic workflows** (one per trigger: steps, idempotency, failure, errors, who calls it). Redknock's are:

| Method term | Redknock |
|---|---|
| Lifecycle | [Run (tape)](lifecycles/run.md), [Day board](lifecycles/day-board.md), [Gnome in a match](lifecycles/gnome.md), [Knock charge](lifecycles/charge.md) |
| Atomic workflow | [SubmitRun](workflows/submit-run.md), [Read day info](workflows/read-day-info.md), [Render a page](workflows/render.md), [Client tick](workflows/client-tick.md), [Build and deploy](workflows/build-and-deploy.md) |
| Request | A signed `/vm.m_call` transaction, or a free `vm/qeval` / `vm/qrender` query |
| Controller | The exported realm function (`SubmitRun`, `Render`): checks input, calls the service, panics on refusal |
| Service | Realm-internal functions in `gno/r/redknock/` that decide and store |
| Repository | The realm's top-level variables (`avl.Tree`s) and the small functions that read and write them |
| Pure core | The rules package, `engine/`: no I/O, no clock, no globals that change |
| Database clock | The block time (`time.Now()` inside a transaction) |

## The non-negotiables, applied

| Method rule | What it means for Redknock |
|---|---|
| **Evidence or it didn't happen** | Every claim about Gno cites the doc page or marks itself **unverified**. Every rule in [02-rules-spec.md](02-rules-spec.md) has a test named after it. Status words on our own pages: VERIFIED (a test or a doc page shows it), UNVERIFIED (believed, not yet shown), UNSEEN (not looked at), CONTRADICTION (two sources disagree; both cited) |
| **No hard-coded numbers without a reason, range or config** | Every constant in the rules and the realm has a name, a value, a reason and a safe range in the spec tables, and lives in one place in code |
| **Try to break it** | The attacker view of each workflow, fuzzing of the tape decoder, and the forged-run test that the demo shows |
| **Read before judging** | We built on Muse's research (`docs/deep-gno.md`) and re-checked the parts we lean on against docs.gno.land on 13 Dec |
| **N/A needs a reason** | The table below gives one for every lens we do not apply |
| **Respect what exists** | The canon in [../what-makes-redknock.md](../what-makes-redknock.md), the cast and the art tools stay as they are; these pages build on them |

## The lenses, one by one

Short names in bold are what other pages cite. Links go to the lens in Esaiae's repo.

| Short name | Lens | Applies here as | Where |
|---|---|---|---|
| **P-core** | [Layering](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/layering.md) ("keep business rules in pure functions, a thin I/O shell") | The rules package is the functional core; the realm and the client are thin shells around it. The realm never re-implements a rule | [01](01-architecture.md), [02](02-rules-spec.md), [04](04-realm.md) |
| **P-authority** | [Rules index](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/rules.md) §1 ("put authoritative logic on the server, never in the client") | The score is computed by the realm's replay. The client's `claimed` score is only compared, never stored | [03](03-replay-format.md), [workflows/submit-run.md](workflows/submit-run.md) |
| **P-boundary** | [Input boundary](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/input-boundary.md) ("validate all untrusted input at the gate, strict bounds") | `SubmitRun` checks the day window, the tape alphabet, the tape length and the tick count before any replay work, and refuses with a typed reason | [03](03-replay-format.md), [04](04-realm.md) |
| **P-idempotent** | [Idempotency](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/idempotency.md) ("a replay returns the original result") | Sending the same tape twice for the same day gives the same score and changes nothing the second time; the key is (player, day, tape hash) | [workflows/submit-run.md](workflows/submit-run.md) |
| **P-one-clock** | [Clock skew](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/clock-skew.md) ("one time source, UTC; do not compare an app clock to the store's") | The day number comes only from the block time, in UTC. The browser clock never decides which day a run counts for | [04](04-realm.md), [lifecycles/day-board.md](lifecycles/day-board.md) |
| **P-atomic** | [Concurrency control](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/concurrency-control.md) ("check-then-write races replaced with atomic operations") | A Gno transaction runs alone and either commits fully or panics and changes nothing, so check-then-write inside `SubmitRun` is safe. We still keep each write in one function so it stays true | [04](04-realm.md) |
| **P-bounded** | [Capacity](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/capacity.md) and [Retention](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/retention.md) | Every stored list has a cap and an eviction rule: top runs per day, days kept, tape bytes. Storage costs real GNOT on chain, so unbounded growth is a bug | [04](04-realm.md), [decisions/0006](decisions/0006-bounded-storage.md) |
| **P-schema** | [Schema evolution](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/schema-evolution.md) | The tape format and the rules carry a version. A stored tape names the rules version it was played on, so a later rules change never re-scores an old run | [03](03-replay-format.md) |
| **P-test** | [Testing](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/testing.md) ("functional core needs zero mocks; state over interaction; no sleeps; inject the clock; a failing regression test before a fix") | Small tests for every rule, golden replays, fuzzing, parity across Go, WebAssembly and Gno. No test sleeps; the rules have no clock to inject | [07](07-testing.md) |
| **P-observe** | [Observability](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/observability.md) ("business events use stable names") | The realm emits one event with a stable name, `RunRecorded`. The client logs one line per run with the rules version and hash | [04](04-realm.md), [05](05-client.md) |
| **P-security** | [Security](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/security.md) ("injection is confusion between code and data"; defence in depth) | Render prints only numbers and addresses the realm made itself, never text a player sent. Only direct user calls may submit | [04](04-realm.md) |
| **P-supply** | [Supply chain](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/supply-chain.md) ("lock; review each new dependency") | Zero Go dependencies outside the standard library. three.js is vendored at a pinned version with its licence. `go.sum` committed if one ever appears | [05](05-client.md), [08](08-conventions.md) |
| **P-rollback** | [Rollback](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/rollback.md) and [Delivery](https://github.com/Amberesaiae/backend-first-principles/blob/8a0bcdc/skills/backend-first-principles/references/delivery.md) | A deployed Gno package cannot be changed. Rollback means deploying a new versioned path (`.../v1`) and pointing the client at it. The client is static, so its rollback is the previous build | [workflows/build-and-deploy.md](workflows/build-and-deploy.md) |
| **P-decide** | [Method decisions](https://github.com/Amberesaiae/backend-first-principles/tree/8a0bcdc/docs/decisions) (context, decision, alternatives rejected, consequences) | Our decision records use the same four headings | [decisions/](decisions/README.md) |

### Lenses that do not apply, and why

| Lens | Why N/A |
|---|---|
| HTTP foundations, CORS, API design (HTTP verbs, status codes) | No HTTP server of ours. The chain's RPC is the only API; the client is static files |
| Auth (sessions, passwords, JWT) | Identity is the wallet's signature. We store no passwords, sessions or tokens |
| Database (Postgres), migrations, migration safety | No SQL database. Realm state is Gno objects; its "migration" is a new package path (P-schema, P-rollback) |
| Caching | Reads are free queries of current chain state. The client keeps only the current page's data |
| Background jobs, queues, webhooks, scheduled jobs | Nothing runs on its own on chain; every change starts from a user's transaction. Old days are evicted inside the next `SubmitRun`, not by a job |
| Rate limiting, load shedding, backpressure | Every transaction pays gas, which is the chain's own rate limit. Our job is to make one replay's cost bounded (P-bounded) |
| Object storage, search, notifications, realtime | No files, no search, no messages, no live multiplayer (out of scope, [01](01-architecture.md)) |
| Multi-region, disaster recovery, zero-downtime deploys | The chain replicates state. The client is static and can be served from anywhere |
| Tenant isolation, privacy, compliance | One public leaderboard. We store a wallet address, a score and a tape, all public by design. No personal data |
| Payments, data integrity with providers | No money moves in Redknock (decision [0005](decisions/0005-no-stakes.md)) |
| Secret rotation, config drift | No secrets: the day seed is public by design (decision [0002](decisions/0002-public-day-seed.md)). The deployer key is Esaiae's and never enters this repo |

## The six views

The method reads every workflow from six views: Request, Data, Failure, Attacker, Operator, Scale. Each workflow page has a short section per view. The two that matter most here:

- **Attacker:** a player who sends a made-up score, a tape for the wrong day, a huge tape, a tape with bad symbols, or a run computed offline with a tool. The first four are refused at the boundary or by replay. The last is allowed by design and stated honestly in decision [0002](decisions/0002-public-day-seed.md).
- **Scale:** the cost that grows is gas per replay (fixed by `RunTicks`) and storage (fixed by the caps). Players add avl nodes, which is O(log n) per write.
