# client/design/ — design tokens

`tokens.json` holds every colour, size and motion value the client draws with, and the five cave themes listed in zone order under `zoneThemes`. Code reads names, not raw values. Game timings are not tokens; they come from the rules. `scripts/check-tokens.mjs` (run by `check.sh`) fails on a missing field, low text contrast, or a theme colour too close to the danger colour. Spec: `docs/foundations/06-design-tokens-and-art.md`.
