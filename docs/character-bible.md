# Character bible

The Knockers of the Deep: nine starting gnomes, six lads and three ladies, how they look, move, talk and react. Canon in [what-makes-redknock.md](what-makes-redknock.md). Renders in [concepts/characters/](concepts/characters/README.md).

## Rules for every gnome

- **Silhouette first.** Each gnome must read from its outline alone at game scale (about 60 pixels tall). Headwear does most of this.
- **Headwear is a slot, not a uniform.** The pointed cap is the guild's old dress and the iconic default. Of the starting nine, three wear it (Bramble, Grum and Hazel), each in its own shape: floppy, kinked and tall and straight.
- **Player colour is the lantern.** The flame, the charge spark and the ground ring carry the player's colour. Coats stay in the natural palette, so a red-capped gnome can still be the blue player.
- **Faces are live.** Brows, lids, eyes and mouth are separate shapes driven by game events (see the face rig below).
- **Family-friendly.** Cartoon cursing only: "blast it!", "dang it!", "rocks and ruin!", or a "@#%!" bubble.

## The nine

### Bramble, the apprentice (cheeky)
- **Look:** classic crimson cap that flops forward, round brass wire spectacles, ginger stubby beard with a curled moustache, freckled peach skin, moss-green coat, mustard scarf.
- **Hook:** youngest blaster to earn the red band, and wants everyone to know.
- **Moves:** bouncy walk, hands on hips when idle, spins the fuse between fingers.
- **Barks:** "Fire in the hole!", "Heh, got you!", "Dang it!"
- **Win:** a cartwheel and a gap-toothed grin. **Lose:** cap pulled over his eyes in a sulk.

### Flint, the surveyor (cool)
- **Look:** brass miner's helmet with a headlamp, round smoked glasses, short dark beard, denim-blue coat, leather vest.
- **Hook:** maps every seam before he blasts it. Never hurries.
- **Moves:** slow walk, arms crossed, taps the headlamp before he lights a charge.
- **Barks:** "Measured twice.", "Mm.", "...Rocks and ruin."
- **Win:** pushes the glasses up one finger, nods. **Lose:** glasses cracked; he polishes them anyway.

### Grum, the charge-master (grumpy elder)
- **Look:** tall dark-red cap with a kink, huge white braided beard with brass rings, enormous brows, mustard coat.
- **Hook:** set his first charge before the others were born, and has opinions about how you set yours.
- **Moves:** heavy stomp, hands behind his back, shakes a fist at blasts.
- **Barks:** "Back in my day!", "Blast it all!", "Hmph."
- **Win:** a single slow clap. **Lose:** a long grumble into the beard, a "@#%!" bubble.

### Ash, the demolition veteran (badass)
- **Look:** bare head with a soot-black mohawk whose tips glow like embers, eyepatch, a scar, full black beard, charcoal coat, oxblood neck bandana, a pickaxe.
- **Hook:** lost an eye to a misfire and has not flinched since.
- **Moves:** shoulders back, slow nod, rests the pick on his shoulder.
- **Barks:** "Stand back.", "That all?", "Heh."
- **Win:** a cool walk away from a blast without looking. **Lose:** spits out a bit of rock and stands up again.

### Pip, the lamp-tender (sweet)
- **Look:** knitted pink beanie with a pom-pom, big blue eyes, rosy cheeks, no beard yet, cream knit coat, pink scarf.
- **Hook:** keeps every lantern in the guild lit, and talks to them.
- **Moves:** quick little steps, hugs the lantern when scared, waves at everyone, even rivals.
- **Barks:** "Oh no oh no!", "Sorry!", "Yay!"
- **Win:** bounces on the spot, lantern held high. **Lose:** wobbly lip, then a brave thumbs-up.

### Tumble, the tinkerer (chaotic)
- **Look:** orange bandana with patches, brass goggles pushed up, frizzy singed hair and beard, wide green eyes, plum coat.
- **Hook:** invented a geode cracker that mostly works.
- **Moves:** never still, skips, laughs at his own blasts.
- **Barks:** "Ooh, what does THIS do?", "Ha-HA!", "Whoops."
- **Win:** a wild laugh with smoke rising from his hair. **Lose:** laughs anyway, then falls over.

### Hazel, the forewoman (bossy)
- **Look:** tall straight navy cap, two thick chestnut plaits over the shoulders tied with brass, bottle-green coat with a cream scalloped hem, a brass whistle on a cord, warm hazel eyes with lashes.
- **Hook:** runs the shift board and blows the whistle before every blast. Nobody knocks out of turn on her crew.
- **Moves:** brisk march, points the way, a sharp blast on the whistle before she lights a charge.
- **Barks:** "Mind the seam!", "By the book!", "Oh, for rock's sake!"
- **Win:** hands on hips and one satisfied nod. **Lose:** blows a plait out of her face and rolls up her sleeves.

### Nell, the powder-keeper (sly granny)
- **Look:** silver-white hair in a big bun held by two red-banded powder sticks, soft brows, rosy cheeks, cranberry coat, cream apron with a pocket, lilac scarf.
- **Hook:** Grum's big sister and keeper of the powder store, the only gnome he still listens to.
- **Moves:** slow shuffle, then suddenly very quick; pats her apron pocket before she lights a charge.
- **Barks:** "Oh, dearie me...", "Mind your step, love.", "Hee hee."
- **Win:** pats a rival on the head on her way past. **Lose:** "Well, I never!" and she straightens her bun.

### Wren, the tunnel runner (fearless)
- **Look:** jet-black high ponytail with a mustard headband, big amber eyes with lashes, deep brown skin, teal coat with a sand hem, a satchel across her body.
- **Hook:** the fastest runner in the guild; she carries messages between the deep crews and has never once been caught by a blast.
- **Moves:** quick bouncy run with the ponytail swinging, crouches low, ready to sprint.
- **Barks:** "Catch me!", "Too slow!", "Oof!"
- **Win:** a backflip. **Lose:** dusts herself off and is ready again at once.

## Live face rig

Each gnome model has: eyelids (upper and lower, closed by rotation), irises that look around, two brows with shape keys (angry, worried, raised, low), and a mouth with shape keys (smile, laugh, frown, grimace, oh, smirk), plus teeth.

| Game event | Face |
|---|---|
| Lights a charge | smirk, brows low |
| Own charge nearby, fuse short | oh, brows worried, lids wide |
| Knocks a rival | laugh, brows raised |
| Knocked silly | lids half, eyes rolling, oh |
| Cracks emberstone | smile with teeth, lower lids up (happy squint) |
| Geode dream: kit | smile, raised brows |
| Geode dream: fizzcap | laugh, flushed cheeks, cackle loop |
| Geode dream: ale | smile, lids heavy, rosy |
| Geode dream: bat | oh, worried, "uh oh" bubble |
| The Deep wakes | grimace, brows angry, "rocks and ruin!" |
| Win / lose | the gnome's own win or lose moment above |

Each archetype plays these through its own filter: Flint's laugh is a smirk, Pip's grimace is a worried oh, Ash barely blinks, Hazel's worry turns to a scowl, Nell never shows more than a sly smirk, and Wren laughs where others would be scared.

## Emote wheel

Eight emotes on a wheel: wave, cheer, laugh, taunt (knock knock), "blast it!", shrug, thumbs-up, sulk. Each shows the face from the sheet above plus a bubble. Emotes are cosmetic and never change the rules.

## Customisation

| Slot | Choices (MVP first) |
|---|---|
| Headwear | pointed cap, miner's helmet, beanie, bandana, bare head with mohawk; later hood, flat cap, top hat |
| Hair | none, plaits, bun with powder sticks, ponytail with headband; later loose, short crop |
| Beard | none, stubble, short, full, braids, long |
| Face | lashes, lip colour |
| Skin | four natural tones |
| Eyes and brows | eye colour, eye size, brow weight |
| Nose | size |
| Coat | natural palette colours |
| Extras | glasses, goggles, eyepatch, scarf, bandana, vest, apron, whistle, satchel, coat hem |
| Lantern | colour is the player colour; later lantern styles |
| Personality | cheeky, cool, grumpy, badass, sweet, chaotic, bossy, sly, fearless: sets idle, walk, barks and win or lose moments |

**On chain:** a gnome's look is a short string of slot numbers saved in the realm under the player's address, and shown next to their gno.land name on the leaderboard. No NFT and nothing to buy.

## What ships when

- **15 Dec (MVP):** the nine starting gnomes as preset looks with their faces and barks; the face rig driven by the events above; no customiser screen yet.
- **16 to 17 Dec:** the customiser with headwear, beard, skin and coat; looks saved on chain.
- **Later:** more slots, lantern styles, emote wheel, voice barks.

## Quality bar

The current models are built by script in Blender: metaball sculpting, procedural materials, an armature with arm IK, and shape keys for the face. They are a big step up from the first concept renders and good enough for a game-scale MVP. They are not yet at the level of a commercial stylised indie game: the cloth has no folds, the hands are mittens, the hair is solid, and the rig is simple. A commissioned character artist working from this bible would raise the ceiling most, starting with Bramble and Ash as the hero sculpts, then retopology and a proper face rig.
