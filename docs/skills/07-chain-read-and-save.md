# 7. Reading and saving on chain

**Learned from:** Gnogolf, Akkadia's client and server split, the Adena docs, and deep-gno.md.

## Reads are free

- The page reads game state with `vm/qeval` (or `vm/qeval_json`) on a getter in the realm. No wallet and no fee.
- Return one compact string per call, and poll on a short timer while a rite is running.

## Writes are one signed call per action

- The page asks Adena to sign one `/vm.m_call` to the realm, either through `window.adena.DoContract` or the `@adena-wallet/sdk` transaction builder.
- Set a tight gas limit from a simulated call, not a fixed large fee.
- Show the move as pending at once (guide 3), and confirm it when the breath resolves on chain.

## Fewer pop-ups

Adena's user guide now describes session accounts: a temporary key, approved once by the main account, with a time limit, a spending limit and a list of allowed realms. If that works on the network we deploy to, a player approves once and then plays without a pop-up for every move. deep-gno.md calls this unverified, so test it on the target network before relying on it.

## Sources

- Gno standard libraries: https://docs.gno.land/resources/gno-stdlibs
- Adena session accounts: https://docs.adena.app/user-guide/sign-in/set-up-session-account
