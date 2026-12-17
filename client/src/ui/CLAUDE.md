# client/src/ui/ — the page around the board

- `screens.js` shows one card at a time, the HUD, the banner, the Knocker picker, the leaderboard table and the touch pad. Element ids match `client/index.html`; change both together.
- `savenote.js` holds every word shown while a run is saved (one approval or two, each failure, the resume note after a reload). Change the words there and in `test/twopart.test.mjs` together.
- `guide.js` holds the tips (`data-tip` on any element) and the first-run guide. Its words are set with textContent, and the guide holds the run while it shows.
- `prefs.js` keeps settings, the chosen Knocker, each day's best and whether the guide was seen on the device. It checks whatever storage returns. Nothing stored here counts for a score.
- Words on cards are plain and short. Offline, say plainly that saving is not switched on; never imply a run was saved when it was not.
- `keepers.js` draws the Keepers wall on the hub (today's or yesterday's top 10 from the realm, Watch on each line, where your best would stand). `main.js` `fillKeepers` reads the realm and picks the words; every state has a plain line (offline build, reading, can't reach the realm, nobody carved yet).
- `chapter.js` holds the five chapter lines (one per zone, in `tokens.zoneThemes` order, each spoken by a different Knocker) and the card that opens a day run or a practice cave. The run waits behind it; any key or tap starts it. Change a line here and in `docs/story-plan.md` section 4 together.
