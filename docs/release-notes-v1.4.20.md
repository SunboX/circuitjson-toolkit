# circuitjson-toolkit 1.4.20

Drilled pads with an outline of their own (`hole_with_polygon_pad`) lie where CircuitJSON
puts them.

- The points of `pad_outline` count from the `x` and `y` of the row, and `ccw_rotation` turns
  the copper together with the hole and its `hole_offset_x`/`hole_offset_y`. Until now the
  points were read as points of the board, so the copper of such pads in files of other
  programs was drawn near the origin of the board, and clicks missed it.
- kicad-toolkit up to 1.3.45 wrote points of the board into this field. Such documents are
  still read as they were meant. They name KiCad as their source, and the row has no
  `pad_outline_origin`. Documents are brought into the form of CircuitJSON when they are
  parsed, prepared, or drawn.
- Rows that count from the pad state `pad_outline_origin: 'position'`. Programs that do not
  know the field can ignore it. Documents that name neither KiCad nor Altium Designer as
  their source do not need it.
- `CircuitJsonPcbHolePrimitiveModel` has methods that read and write these outlines, for
  toolkits that build or convert rows themselves: `canonicalRows`, `outlineFields`, and
  `withUnturnedOutline`.
- `holeX` and `holeY` of a hole beside the middle of such a pad follow the `ccw_rotation` of
  the row, as its copper does.

## Compatibility

- Rows that were built without a source and with points of the board have to be rewritten with
  `CircuitJsonPcbHolePrimitiveModel.outlineFields()`.
