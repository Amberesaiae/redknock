# Concept images

Six concept images of how Redknock should look, made on 13 Dec 2026 before any game code, so the look can be agreed first.

| Image | What it shows |
|---|---|
| [01-arena-in-play.png](01-arena-in-play.png) | The Lantern Galleries mine in play from the fixed game camera, with the HUD strip: four gnome chips, the timer, your knocks, reach and kick |
| [02-gnome-closeup.png](02-gnome-closeup.png) | The six poses (cheer, giggle, wave, shiver, bow, sulk) with emote bubbles |
| [03-blast-chain.png](03-blast-chain.png) | A blast setting off a second knock in the same tick, barrels breaking, the next knock waiting |
| [04-zones.png](04-zones.png) | Four of the five zones side by side, each with its twist |
| [05-cave-in.png](05-cave-in.png) | The last 20 seconds: rock has filled the outer ring and the next squares glow before their rock lands |
| [06-title.png](06-title.png) | Title screen and main menu |

**How they were made.** No 3D browser was available where these were made, so they come from a small preview renderer written for this purpose ([tools/concept-render](../../tools/concept-render/README.md)): signed-distance shapes, one shadowed key light, a sky and ground fill, ambient occlusion, bloom only on emitters and ACES tone mapping, the same recipe the [art bible](../art-bible.md) sets for the three.js game. The game itself will be built in three.js; these images show the target, not the final frames. Every shape, name and layout is our own.
