# 0007 Namespace, package paths, and private or public realm

Date: 2026-12-13 · Status: **Open: Esaiae decides before the first testnet deploy**

## Context
A Gno package path includes a namespace the deployer controls (their `g1…` address or a registered name). A mainnet path cannot change. Muse's research notes that re-uploading a realm marked private loses its storage deposit (**unverified**). The rules say the project name must not start with "Gno".

## Options
1. `gno.land/p/<name>/redknock/engine/v0` and `gno.land/r/<name>/redknock`, under a registered user name. Readable; needs the name registered.
2. The same under the deployer's `g1…` address. No registration; less readable.
3. Realm `private = true` in `gnomod.toml`, or not. Private stops other packages importing it; it does not hide state.

## Recommendation
Option 1 if the name can be registered on both testnet and mainnet before 15 Dec; otherwise option 2. Realm public (not private), so others can build on the leaderboard.

## Until decided
Docs write `NAMESPACE`. Code uses the lowercase token `namespace` (for example `gno.land/p/namespace/redknock/engine/v0`), because Gno package paths are lowercase (**unverified** against the toolchain, which is not installed here). Before the first deploy a script writes the chosen value into a deploy copy; the committed sources keep the token.
