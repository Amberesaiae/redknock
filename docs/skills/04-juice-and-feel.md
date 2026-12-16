# 4. Juice and feel

**Learned from:** the polish in shipped Ebitengine games (Odencat's titles, NebuLeet), the easing and tweening libraries around Go engines, and common game-feel practice.

"Juice" is everything that makes an action feel strong without changing the rules. All of it is cosmetic and lives in the page.

## The toolkit

- **Easing curves.** Ease-out cubic for things arriving, ease-in-out cubic for camera moves, ease-out back (a small overshoot) for things popping in, like a blessing tile or a cap.
- **Squash and stretch.** A gnome squashes as it lands from a hop and stretches as it leaps. A knock swells before it answers.
- **Anticipation.** The fuse spark speeds up and the knock shakes in its last breath, so the blast is never a surprise.
- **Hit-stop.** Freeze the picture for 60 to 100 ms when a knock answers or a cap falls. It makes the impact land.
- **Screen shake.** Small, short and decaying, scaled by the size of the chain. Keep a setting to turn it off.
- **Particles.** Sparks on a knock, dust on a step, wood chips from a barrel, a puff when a cap falls. Many small, short-lived particles look better than a few large ones.
- **Chain rhythm.** Stagger each link of a chain by a few tens of ms and raise its sound in pitch, so a chain reads as a rising cascade.
- **Faces.** Gnomes react: a grin when they plant, wide eyes when a flame is close, a giggle when another gnome falls. These sell the "busy, laughing" cult Esaiae described.
- **Sound.** Every action has a sound, and the same action varies a little in pitch each time so it never feels robotic.

## Watch for

- Juice must never hide information. The board stays readable in the middle of a chain.
- Keep a quiet mode: shake off, fewer particles, for players who prefer it.
