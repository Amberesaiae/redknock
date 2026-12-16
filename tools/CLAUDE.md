# tools/

Scripts that make concept art and assets. Nothing here ships in the game or runs on chain. Rules: [../CLAUDE.md](../CLAUDE.md). Plan: [../docs/build-plan.md](../docs/build-plan.md). Scorecard: `docs/scorecard.md` (kept in the private repo).

## Rules here

- One folder per tool, each with a README that says how to run it and what it writes.
- Tools write outputs to docs/concepts/ or assets/, never into the rules package, the realm or the client source.
- Pin versions in the README (Python, Blender's bpy). Do not add installs to setup steps without the person's yes.
- No downloaded models, textures, fonts or sounds unless their licence allows it and the README names the source. Prefer procedural.
