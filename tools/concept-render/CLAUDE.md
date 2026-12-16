# tools/concept-render/

The first concept renderer: a Python signed-distance ray marcher that made docs/concepts/01-06. Rules: [../../CLAUDE.md](../../CLAUDE.md). Scorecard: [../../docs/scorecard.md](../../docs/scorecard.md).

## Rules here

- Kept as a record of the first look. New character and item art comes from ../blender-gnomes.
- It still draws round bombs. If you touch it, change bombs to red-band knock charges per ../../docs/what-makes-redknock.md; do not add new bomb art.
- Pure Python with NumPy and Pillow; keep it that way.
