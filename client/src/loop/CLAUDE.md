# client/src/loop/ — the fixed-step loop

The rules step exactly 50 ms of game time per tick (TPS 20) whatever the frame rate; drawing interpolates between the last two snapshots. A long frame is capped at 250 ms. Never step the rules from anywhere else. Tested in `test/loop.test.mjs` with a fake clock.
