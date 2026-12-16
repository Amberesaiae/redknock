# gno/r/redknock/filetests/ — end-to-end Gno file tests

Each file runs `main` as its own small realm and compares the output with the `// Output:` or `// Error:` lines at the bottom. Run with `gno test ./gno/r/redknock` (needs the Gno toolchain; not run in the build session yet).

- `z1_submit_filetest.gno` — a user saves an idle run of today's mine: rank 1, tape stored, address on the leaderboard, link on the page.
- `z2_notuser_filetest.gno` — another realm calls `SubmitRun`: refused.
- `z3_dayclosed_filetest.gno` — a run for two days ago: refused.

Error lines must match the panic text exactly. Never weaken an expected output to make a test pass without knowing why it changed.
