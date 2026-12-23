# circuitjson-toolkit 1.4.22

Pads, holes, and texts of KiCad boards are turned the right way.

- KiCad boards that were saved as CircuitJSON showed the pads, slots, and texts of parts on
  the top turned the other way. A pad at 30 degrees was drawn at -30, and texts at 90 degrees
  read downwards instead of upwards. Pads at multiples of 90 degrees look the same either way.
- Clicks, clearance checks, and the drawing read the same angles, so clicks meet these pads
  where they are drawn.
- The rows of kicad-toolkit state angles counter-clockwise for parts on the top and
  clockwise for parts on the bottom, on boards that count `y` down. Primitives now hold
  them in the axes of the board, see [Model format](model-format.md).
- Parts on the bottom, boards from Altium Designer, and boards that count `y` up were right
  before and are unchanged.

## Compatibility

- Rows are unchanged. `rotation` and `holeRotation` of primitives of KiCad boards have the
  opposite sign on the top. Hosts that corrected them on their own have to stop doing so.
- `CircuitJsonPcbPrimitiveBuilder.build()` and `buildInteraction()` take the source format
  of the document as the option `format`. It is only needed for rows that do not name their
  source.
