# The story of Red Knock

Esaiae's ask (17 Dec, on a call): the first time a player joins, the game should open like a story, so everything makes sense; it must say why the game exists and why the gnomes fight each other. This page is that story. It grows out of the canon in [what-makes-redknock.md](what-makes-redknock.md) and the cast in [character-bible.md](character-bible.md); nothing here changes a rule. The opening the player sees (client/src/ui/story.js) tells it in five short beats.

## The short version

The Ember Heart under the mountain has gone cold, and the lanterns of Knockhollow are going out. Each day the Knockers' guild opens one seam of the Deep. Four Knockers go down to fight for it in the Red Knock, the guild's old trial: paper charges that knock you silly but never hurt you. Two minutes later the Deep wakes and the roof comes down. In each run, the last gnome still lit claims the seam. Across the day, whoever brings up the most light is the Keeper of the Spark: they carry the day's spark to the Heart, and their name is carved into the mountain.

How it reaches the screen, zone by zone and menu by menu, is in [story-plan.md](story-plan.md).

## The world

**Knockhollow.** A village of round doors under the old wood. Every home burns an ember lantern, and every lantern was lit from one place: the Ember Heart.

**The Ember Heart.** A great stone of emberstone at the very bottom of the Deep, the warm red ore that glows from inside. It warms the rock above it, and the rock grows emberstone while it is warm. The Heart has gone cold. Nobody knows why; Grum says it has happened once before, in his grandmother's day.

**The Deep.** The mine under Knockhollow, five depths from the top down: the Mossy Upper Workings, the Lantern Galleries, the Crystal Hollow, the Frost Shaft and the Ember Deep, the last of them nearest the Heart. The Deep sleeps, and its rock is soft while it sleeps. Knock it too often and it wakes.

**The lanterns are going out.** With the Heart cold, no new emberstone grows. Each lantern in Knockhollow is fed from the emberstone the guild brings up, so every piece counts, and every Knocker's own home is waiting on it.

## Why they fight

The question every new player asks, and the one Esaiae asked first.

1. **There is not enough for everyone.** With the Heart cold, a seam holds a day's worth of emberstone at most. Four crews want it, and each has a street of lanterns at home.
2. **The guild forbids real fights.** Long ago, in the Long Dark, crews fought over seams with picks, and the guild nearly broke apart. Since then the law has been plain: a seam two crews both claim is settled by a **Red Knock**, and only by a Red Knock.
3. **A Red Knock hurts nobody.** It is fought with the guild's red-band knock charges: paper-wrapped powder that throws out a shockwave of rock dust. A gnome caught by a knock is knocked silly (dizzy, singed and spun) and their lantern loses a flame. Three flames out and they walk home. Nobody is ever hurt, and that is why the band is red: it marks the charge as the trial's, safe to set at a rival.
4. **The trial is also the work.** The same charges crack the rock and the emberstone in it. Every knock is a choice: dig for light, or knock a rival out of the seam.
5. **Only one spark goes down.** The Heart takes one spark at a time; two lanterns at once would gutter it. So each day the guild sends down one spark only, from the lantern of the Knocker who brought up the most light. That Knocker is the day's **Keeper of the Spark**, and their name is carved into the mountain.

So the gnomes are not enemies. They are rival crews of one guild, settling a hard winter the only way their law allows, and they shake hands at the top.

## How every rule fits the world

| In the game | In the world |
|---|---|
| The two-minute run | A seam stays safe for two minutes of knocking. Then the Deep wakes. |
| The cave-in from 0:20 | The Deep waking: the roof comes down from the edges and the lanterns gutter. |
| Score | Light brought home: rock cracked, emberstone dug, and rivals knocked out of the seam (their claim passes to you). |
| Three lantern flames | Your lantern is your light and your luck. A knock that catches you puts one flame out. |
| Knocked silly | The trial's only harm: dizzy, singed and spun, for a moment. |
| Barrels and kit | Guild stores left in the seam: a powder satchel (one more charge), a powder horn (one more square of reach), iron-toe boots (kick a charge along). |
| Dreaming geodes | Deep rock that dreams; crack it and you get what it is dreaming of. Rare dreams: fizzcap brew, gnome ale, a bat-dream. |
| Today's cave, the same for everyone | The one seam the mountain opened today, from one of the five depths. Every Knocker in the world goes down the same seam. (The day's seed comes from the chain's clock.) |
| The last gnome still lit | Claims the seam: the guild's bonus for the Knocker who stays lit to the end. |
| Practice cave | A spare seam for trying things, off the record. |
| The leaderboard on Gno.land | The mountain wall where Keepers' names are carved. The guild's tally-keepers replay every run knock by knock before they carve it, so nobody can fib about a score. |
| The autopilot | An old Knocker showing a new one how it's done. |

## The nine and why each goes down

Every Knocker plays by the same rules; their reasons are what make the pick personal. One line each on the title screen.

| Knocker | Why they go down |
|---|---|
| **Bramble**, the apprentice | Youngest ever to earn the red band, and wants to carry the spark before anyone calls it luck. |
| **Flint**, the surveyor | Has mapped every seam down to the Heart, and trusts nobody else to find the way. |
| **Grum**, the charge-master | Carried the spark the last time the Heart went cold, and won't let it go out on his watch. |
| **Ash**, the demolition veteran | Worked half his life in the dark after a misfire took his eye. No young Knocker should have to. |
| **Pip**, the lamp-tender | Keeps every lantern in Knockhollow lit, and can't bear to watch them go out one by one. |
| **Tumble**, the tinkerer | Is certain his geode cracker can wake the Heart in one go. Mostly certain. |
| **Hazel**, the forewoman | Thinks the trial is run sloppily these days, and means to win it by the book. |
| **Nell**, the powder-keeper | Fills every charge in the guild herself, and fancies seeing her own name on the wall for once. |
| **Wren**, the tunnel runner | Knows every shortcut in the Deep and has never been caught by a knock. Wants her name carved first. |

## The opening, beat by beat

Shown once, the first time someone opens the game, over the live cave. Skippable at any point; How to play and Settings can show it again.

1. **Knockhollow.** "Under the old wood lies Knockhollow, a village of lanterns. Every one of them was lit from the Ember Heart, deep below the mountain." Art: the nine Knockers of the guild.
2. **The Heart goes cold.** "This winter the Heart has gone cold. No new emberstone grows, and the lanterns are going out, one street at a time." Art: the Ember Heart, warm, then cold.
3. **The Red Knock.** "There isn't enough light for every crew. So, by the guild's oldest law, rival crews settle a seam with a Red Knock: red-band charges that knock you silly but never hurt you." Art: the red-band knock charge.
4. **Two minutes.** "Each day the guild opens one seam. Four Knockers go down. Crack rock, dig emberstone, knock the others out, and get clear before the Deep wakes and the roof comes down." Art: today's four Knockers, the player's pick first.
5. **The Keeper of the Spark.** "Whoever brings up the most light carries the day's spark to the Heart, and their name is carved into the mountain on Gno.land, where every run is replayed knock by knock so nobody can fib." Art: the carved Keepers' wall. Then: "Choose your Knocker."

## Words we keep

Charge, knock, reach, flames, kit, seam, the Deep. Never "bomb", "lives" or "power-ups" in player-facing text (CLAUDE.md). Family-friendly: nobody is ever hurt, only knocked silly.
