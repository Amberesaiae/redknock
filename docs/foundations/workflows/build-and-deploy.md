# Workflow: build and deploy

| | |
|---|---|
| Id | `WF-ship` |
| Trigger kind | user-action (a commit; a deploy only with Esaiae's yes) |
| Entry | `scripts/check.sh`, `scripts/sync-gno.sh`, `scripts/build-wasm.sh` (planned) |

```mermaid
flowchart TD
    subgraph local["every commit (this repo, no chain)"]
        A["edit engine/ + spec page"] --> B["scripts/check.sh<br/>gofmt, vet, determinism grep,<br/>go test, wasm test"]
        B --> C["scripts/sync-gno.sh<br/>engine/*.go → gno/p/…/engine/*.gno"]
        C --> D["gno test ./gno/... (if gno installed)"]
        D --> E["scripts/build-wasm.sh<br/>client/wasm/rules.wasm + wasm_exec.js"]
        E --> F["commit + push"]
    end
    subgraph gated["needs Esaiae's yes, each time"]
        G["choose namespace and paths<br/>(decision 0007)"] --> H["testnet faucet → deployer key<br/>(Esaiae's key, never in repo)"]
        H --> I["gnokey addpkg engine package"]
        I --> J["gnokey addpkg realm"]
        J --> K["smoke run: save, read, forged refusal"]
        K --> L["host the static client"]
        L --> M["mainnet gnoland-1: same steps<br/>with the organisers' GNOT, if screened"]
    end
    F --> G
```

## Gates

| Step | Why it waits for a yes |
|---|---|
| Any deploy (`addpkg`) | Uses a wallet key and GNOT; a package path can never be changed or removed |
| Creating or using a key | It is Esaiae's identity on chain |
| Making the repo public | Required for submission, but it is Esaiae's call when |
| Hosting the client | Choice of host and domain is Esaiae's |

## Rollback

A deployed package cannot be changed (**P-rollback**). A fix is a new versioned path (`…/engine/v1`, `…/redknock/v2`) and a client pointing at it; the old realm keeps its history. The client is static, so its rollback is re-hosting the previous build. Because of this, the first testnet deploy is a rehearsal for the mainnet one, and the paths are chosen once (decision [0007](../decisions/0007-namespace-and-paths.md)).

## Supply chain

Go standard library only; Gno packages only from the chain's own `p/nt/…` set (`avl`); three.js vendored at a pinned release. Nothing is installed at build time from a floating version (**P-supply**).
