# Engine study

Copied from the hackathon research doc on 13 December 2026.

## How bomb-grid games work, and Redknock's own engine (13 December)

We copy nothing from Konami: no art, sprites, sounds, music, code, level layouts, character names or the Bomberman name. This section studies how the genre works from public write-ups, wikis and open-source clones' docs, then sets out Redknock's own design.

### Part 1: how the genre works

**Grid and walls.** The arena is a grid, usually odd-sized (Pommerman uses 11 by 11). Hard pillars sit on every other tile and never break. Soft blocks fill most of the rest, with the four corners left clear so nobody starts trapped. Pommerman also mirrors the board so every start is equal.

**Movement.** Players move in four directions between tile centres. Speed starts around 3 tiles a second and power-ups raise it to about 5. Most games are forgiving at corners. When you push into a wall but stand slightly off the lane, the game nudges you sideways into the lane (edge sliding). Clones do this with a tolerance band: if you are within about a third of a tile of the opening, you slide toward its centre. Without it the game feels sticky.

**Bombs.** The fuse lasts about 2.5 to 3 seconds; Pommerman uses 10 steps. You start with one or two bombs and get each one back when it explodes. You can't stack two bombs on one tile. A fresh bomb lets its owner walk off it, then becomes solid for everyone, so bombs double as walls that trap people.

**Blast.** Flames spread in a plus shape up to the bomb's range (2 at the start, up to about 8) and last about half a second. Hard walls stop the flame. A soft block breaks and stops it, revealing anything hidden inside. A loose power-up on the floor is destroyed and stops it. Another bomb is set off at once.

**Chain reactions.** A flame that touches a bomb sets it off at once, faster than anyone can walk between them. Engines handle this with a queue: every bomb set off this tick goes into it, each explosion adds the bombs it touches, and the queue empties before anyone moves. Damage is checked after every flame of that tick is placed, so two players caught by one chain die together.

**Power-ups.** The classic three are extra bomb, longer range and faster feet. Later ones add kick (walking into a bomb slides it until something stops it), throw or punch, and a remote trigger. Pommerman hides a power-up in half of the soft blocks. A newly revealed power-up is protected from the blast that uncovered it for about half a second.

**Enemies (single player).** Enemies range from random walkers to chasers that find a path. A good bot keeps a danger map: every tile a live bomb will reach, marked with the tick it explodes. Before placing a bomb, the bot checks there is a safe tile it can reach in time; then it goes toward crates or players. Search methods such as Monte Carlo trees work better than minimax, because four players move at the same time.

**End of a battle round.** The last player standing wins the round, and matches are best of several rounds. Rounds last about 2 minutes. In the last minute, solid blocks fall in a spiral from the edges and crush anyone underneath, which forces a finish. If the last players die on the same tick, it's a draw, and the round is replayed.

**Netplay and replays.** The proven method is deterministic lockstep. Peers send only their inputs each tick, never positions, and every machine runs the same rules on a fixed timestep to get exactly the same result. Floating-point maths can differ between machines, so engines that must agree use whole numbers. Seeding the random generator from the match seed keeps chance identical too. A replay is the same thing saved: the seed plus the list of inputs.

### Part 2: Redknock's own engine

The engine is a small Gno package that both the web page and the realm run. The page uses it to play smoothly, and the realm replays the same inputs to check a score, as Gnogolf does.

- **Whole numbers only.** One tile is 16 steps wide. Positions, speeds and timers are whole numbers, so every machine and the realm get the same answer.
- **Fixed clock.** The simulation runs at 20 ticks a second, and the page draws in between for smooth motion. A round of 2 minutes is 2,400 ticks.
- **Our own timings.** Settled in code and canon: the fuse lasts **60 ticks** (3 seconds) and the knock (our blast) lasts 10 ticks. (An earlier draft of this study said 48; 60 is the ruling.) Walking starts at 1 step a tick (about 1.25 tiles a second) and caps at 3.
- **Corner help.** If a gnome is within 5 of the 16 steps of a lane, it slides toward the lane's centre by 1 step a tick.
- **Fixed chain order.** Bombs go off in the order they were placed (tick, then id). Every knock of a tick is laid down first, then hits are counted, so it's always the same and always fair.
- **Simultaneous moves.** Every gnome's intent is read first, then moves are resolved together. Two gnomes stepping into one tile both bounce back.
- **Fair luck.** The Daily Mine seed decides at the start what every crate holds, so the order you break them in doesn't change your luck, and anyone can check it.
- **Replay string.** Inputs are stored as changes only (tick and key), packed short. Posting a score sends the seed and that string in one transaction, and the realm replays it.
- **Still to measure.** Replaying 2,400 ticks in the realm may cost a lot of gas. If it does, the realm checks a 10-tick-a-second version or caps rounds at 90 seconds. A local Gno measurement would settle it.

### Part 3: what makes it Redknock and not a clone

- **Knocked silly, never killed.** A knock doesn't kill a gnome. It sends the gnome tumbling home dizzy, and it loses a lantern. The last gnome with a lantern lit wins. That keeps the game cheerful and gives laughs a reason.
- **Gnomes with faces.** Real gnomes with pointed red caps, white beards, rosy cheeks and big smiles. They grin when they place a bomb, giggle when a knock lands near a rival, laugh out loud when they win and look sheepish when knocked silly. Little emoji bubbles pop above them (a grin, a giggle, a gasp).
- **A busy, living mine.** Dust puffs, sparks, bats in the rafters, ore that glints, and the old knockers tapping in the walls as background sound. All of it is our own art and our own sounds.
- **The lantern runs low (our sudden death).** In the last 30 seconds the mine darkens from the edges inward. Gnomes outside the light can't see bombs, and the dark tiles crumble. No falling-block spiral.
- **Mine treasures, not stock power-ups.** Crates are ore seams. They drop kit of our own: a powder satchel (+1 charge), a powder horn (+1 reach) and iron-toe boots (**kick** a charge down the seam; settled — the boots do not add speed).
- **Built for gno.land.** A Daily Mine everyone plays from the same seed, free play with one approval to save a score, ghost races against anyone's best run, and a hall where players can submit their own gnome brains for others to race.

### Sources

- Bomberman field manual (bomb rules, blasts, chains, kicks, sudden death): https://bomberman.game/field-manual/
- Super Bomberman gameplay, StrategyWiki (3-second fuse, battle rounds, closing walls): https://strategywiki.org/wiki/Super_Bomberman/Gameplay
- Pommerman paper (11 by 11 board, 10-step fuse, power-ups in half the crates, ties): https://ar5iv.arxiv.org/html/1809.07124
- Building an Atomic Bomberman clone, part 6 (no stacking, bombs as walls, walking off your own bomb): https://dev.to/tomerl1/building-an-atomic-bomberman-clone-part-6-the-three-rules-that-make-bombs-feel-fair-4cco
- Smooth tile movement with sliding (corner tolerance): https://paladin-t.github.io/articles/smooth-tile-based-movement-algorithm-with-sliding.html
- Edge sliding in tile maps, NES style: https://jvm-gaming.org/t/solved-edge-sliding-in-tile-maps-nes-bomberman-style/54913
- Bomberman AI discussion, gamedev.net (danger checks, path search, Monte Carlo trees): https://gamedev.net/forums/topic/641967-bomberman-ai-approach/5054947/
- Deterministic lockstep, Gaffer on Games (inputs only, fixed timestep, floating-point risk): https://gafferongames.com/post/deterministic_lockstep/
- Not read: the Bombermaaan source page on GitHub, because the fetch service's limit on GitHub stopped both tries.
