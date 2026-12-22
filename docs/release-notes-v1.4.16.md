# circuitjson-toolkit 1.4.16

Board drawings place mirrored texts as they stand on the board.

The board drawing did not read `is_mirrored`. A text on the bottom with a left or right
anchor ran to the wrong side of it, and a text that reads backwards on the board looked
like any other.

## Board drawings

- A text on the bottom is readable as before. With a left or right anchor it covers the
  area it has on the board.
- A text that states `is_mirrored: true` on the top, or `false` on the bottom, reads
  backwards on the board and is drawn that way.
- Without a statement a text can be read from its own side. This is how tscircuit writes
  its silkscreen, and how its viewers and its KiCad export read a missing field.
- Centered texts that can be read are drawn as before.

## For hosts

- `text-anchor` of a text on the bottom names the drawn end. Hosts that turn the drawing
  of the bottom over exchange `start` and `end`. See [the API](api.md).
- Primitive models, hits, and selection bounds are unchanged.

## Verification

- Silkscreen, copper, and fabrication texts with three alignments, four angles, and all
  statements on both sides, 216 cases, against their place on the board: no difference.
  Version 1.4.15 had 120 of them wrong.
- The complete package suite, formatting check, feature check, and packed-entrypoint
  checks gate the release.
