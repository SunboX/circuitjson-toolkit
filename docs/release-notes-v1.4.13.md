# circuitjson-toolkit 1.4.13

Boards of other programs are drawn with their north at the top.

CircuitJSON counts `y` up, SVG counts it down. The board drawing used the numbers as
they are, so boards of tscircuit and other programs stood upside down: a part at the
upper edge was drawn at the lower one, and turned parts leaned the wrong way.

## Board drawings

- Boards that count `y` up are turned over about the middle of their bounds. The
  drawing keeps its area, texts stay readable, and angles turn counter-clockwise.
- This holds for `PcbSvgRenderer`, `CircuitJsonPcbSvgRenderer`, and render plans.
- Documents that the KiCad and Altium Designer toolkits write count `y` down. Their
  drawings are the same as before, character by character.
- The canonical rows of the Gerber toolkit keep the fabrication axes, which count `y`
  up. They are drawn upright as well.

## For hosts

- The root element of a turned drawing states `data-pcb-y-sum`, the sum of a board
  `y` and its drawn `y`. Hosts that map the pointer to the board, or draw onto the
  picture, need it. See [the API](api.md).
- Primitive models, hits, selection bounds, and all other data stay in board
  coordinates. Component keys are unchanged.

## Known limits

- Schematics of other programs are still drawn as if `y` pointed down.

## Verification

- Tests with made-up boards compare place and angle of pads, tracks, and texts for
  both directions of `y`, and check that hits stay in board coordinates.
- Both sides of a made-up board, once named KiCad and once Altium Designer, gave the
  same drawings as 1.4.12.
- The benchmark of the board drawing states KiCad as source of its rows, so its frozen
  baseline keeps measuring the same picture.
- The complete package suite, formatting check, packed-entrypoint checks, and
  npm dry-run gate the release.
