# client/src/ — the client's code

Plain ES modules, loaded by the browser as they are. `main.js` wires the rest and runs one mode at a time (attract, day, practice, watch, replay, ghost).

- `sim/` reads the rules; `loop/` and `input/` drive them; `render/` and `audio/` show them; `ui/` is the page around the board; `chain/` is the only network code.
- Keep the one-way flow: rules → snapshot → views. A view never writes to the rules, and nothing here re-implements a rule in JavaScript.
- Text from the chain or from storage is data: set it with `textContent`, never `innerHTML`, and check what storage returns before using it.
