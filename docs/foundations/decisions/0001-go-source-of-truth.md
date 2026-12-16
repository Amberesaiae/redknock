# 0001 One rules source in Go; the Gno package is generated

Date: 2026-12-13 · Status: Accepted

## Context
The same rules must run in the browser (to play) and on chain (to judge). Two copies drift. Gno is close to Go but its toolchain is not installed in this session, and Go has mature tests, fuzzing and a WebAssembly target.

## Decision
Write the rules once in Go, in `engine/`, inside a subset that is also valid Gno (no imports, no maps, no floats, no goroutines, no package-level `var`). `scripts/sync-gno.sh` copies the files to `gno/p/NAMESPACE/redknock/engine/v0` as `.gno` with a generated header. The same goldens are replayed in Go, WebAssembly and Gno.

## Alternatives rejected
- **Write in Gno, port to Go for the browser:** no Gno toolchain here, weaker test tools, and the port is a second copy.
- **Rules in JavaScript for the browser:** a second implementation in another language; parity becomes a hope.
- **Run Gno in the browser:** no maintained Gno-to-WebAssembly path we could verify.

## Consequences
Engine code is a little more manual (hand-written sorting and number formatting). The subset is enforced by `scripts/check.sh`. Gno compatibility is **unverified** until `gno test` runs on the generated package.

## What would change it
If Gno rejects something in the subset that we cannot avoid, the generator learns a rewrite for it; if that grows large, revisit.
