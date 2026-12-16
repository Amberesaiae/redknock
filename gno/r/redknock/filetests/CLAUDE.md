# gno/r/redknock/filetests/ — end-to-end Gno file tests

Each file runs `main` as its own small realm and compares the output with the `// Output:` or `// Error:` lines at the bottom. Run with `gno test ./gno/r/redknock` (through `scripts/gno-test.sh`, which `scripts/check.sh` runs).

- `z1_submit_filetest.gno` — a user saves an idle run of today's mine: rank 1, tape stored, address on the leaderboard, link on the page.
- `z2_notuser_filetest.gno` — another realm calls `SubmitRun`: refused.
- `z3_dayclosed_filetest.gno` — a run for two days ago: refused.
- `z4_event_filetest.gno` — one `RunRecorded` event (day, player, score, rank) for a saved run, none when the same run is sent again.
- `z5_twopart_filetest.gno` — a long autopilot run saved in two crossing calls: `StartRun` returns -1 and leaves a waiting run, `FinishRun` records it at rank 1 and clears it.
- `z6_nofirstpart_filetest.gno` — `FinishRun` with no first part waiting: refused.

Error lines must match the panic text exactly. Never weaken an expected output to make a test pass without knowing why it changed.
