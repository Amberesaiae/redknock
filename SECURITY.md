# 🔒 Security policy

Red Knock's realm is the referee: it replays every submitted run and refuses any score that doesn't match. A hole in that check, or anything that lets someone change another player's record, matters to us even though nothing of value is ever won.

## Reporting a problem privately

**Please don't open a public issue for a security problem.** Report it to the repository owner through GitHub's private vulnerability reporting instead:

1. Open the repository on GitHub and go to its **Security** tab.
2. Choose **Report a vulnerability**.
3. Fill in the form: what the problem is, how to reproduce it, and what it lets someone do.

Only the repository owner sees the report. If the **Report a vulnerability** button isn't there, private reporting may be switched off; open an issue that says only that you have a security report and would like a private way to send it, with no details, and the owner will reply.

## What helps us most

- The **day and seed**, the **tape** and the **claimed score**, if the problem is about a run being accepted or refused wrongly. A run can be replayed locally with `go run ./cmd/rk play -seed N -tape TAPE`.
- The **realm path** and **chain** you tested against, and any transaction hash.
- For the browser client: the page address, your browser, and the `[redknock]` line from the developer console.

Please test against your own runs and accounts only, and don't spam the shared testnet.

## What is in scope

| In scope | Not a security issue |
|---|---|
| The realm accepting a run whose replay doesn't give the claimed score | The daily seed being public: anyone may search for a perfect run, and we say so openly ([decision 0002](docs/foundations/decisions/0002-public-day-seed.md)) |
| Writing to, or wiping, someone else's leaderboard entry or record | A full-length run costing more gas than one block allows: a known limit, see [testing 7.7](docs/foundations/07-testing.md#77-what-only-gno-can-confirm) |
| A tape or call that makes the realm store something it shouldn't, or grow without bound | Bugs in play that don't touch saving or the leaderboard: please use the bug form |
| The client sending a transaction you didn't approve, or to a realm you didn't expect | |
| The rules giving different results in Go, the browser and Gno for the same tape | |

## Which versions

The deployed realm on the Onyx testnet (`gno.land/r/g1kwxtxsvdm9r54sn8ckjsntl5ufr326z02fsrfz/redknock`) and the code on the default branch. A published Gno package can never be changed, so a fix ships as a new package path and the links in the README move to it.
