# assets/gnomes/

The nine Knockers as glTF binary files, exported by tools/blender-gnomes. Rules: [../../CLAUDE.md](../../CLAUDE.md). Cast: [../../docs/character-bible.md](../../docs/character-bible.md). Scorecard: [../../docs/scorecard.md](../../docs/scorecard.md).

## Rules here

- Do not edit these files by hand; change the scripts and export again.
- The client drives faces by shape key name and arms by bone name; see ../../tools/blender-gnomes/CLAUDE.md for the names.
- Budget, checked by client/test/character.test.mjs: two meshes, one material, vertex colours, under 15,000 triangles and 600 KB a gnome, all ten face keys and the six moved bones.
- The player colour is applied by the client to the lantern, charge spark and ground ring, never baked into the coat.
