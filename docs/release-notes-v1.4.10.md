# circuitjson-toolkit 1.4.10

The shared schematic drawing is readable for every document now. Until now it
drew generated labels, strokes, and markers with fixed sizes around one
drawing unit. Documents that space their pins 10 units apart showed names of
little more than one pixel, and documents in CircuitJSON standard units
disappeared below strokes wider than a whole symbol. Authored text colors were
dropped, and rows without a color turned black or stayed invisible.

## Sizes follow the sheet

- Labels without a `font_size` use the typical text height of the selected
  sheet, limited by the distance between neighboring ports. Documents without
  any text size derive it from the pin spacing.
- Strokes, default dashes, port terminals, junctions, probes, and diagnostic
  markers scale with that label height. Authored sizes stay untouched.
- Content bounds use the same sizes as the drawing.

## Colors and themes

- `schematic_text` and `schematic_net_label` rows show their authored `color`.
- Uncolored rows use themeable variables with light fallbacks instead of the
  black SVG default. Groups, tables, and debug shapes are outlines, and
  traces are visible without further host styles.
- A host theme can derive paints from authored colors through
  `--schematic-authored-stroke` and `--schematic-authored-fill`.
- Lines with a `stroke_width` of zero take the default width. Shapes with a
  zero width keep a missing border.
- Filled shapes are drawn below lines and traces. Until now they covered the
  symbol graphics inside them.

## Labels where a reader expects them

- A component that owns drawing rows no longer gets its name, or a stand-in
  box, a second time. `show_label` and `is_box_with_pins: true` still decide
  explicitly.
- Port names read inside the symbol on all four sides, bare pin numbers stand
  beside the pin, and `display_pin_label` states or hides a label. Generated
  boxes draw pins of a stated length.
- Multi-line texts keep one line below the other, the names of groups and
  debug outlines sit on the outline, and probe names stay clear of their trace.
- `schematic_trace.junctions` are drawn as dots.

The direct `CircuitJsonSchematicSvgRenderer` extension entry keeps its
original markup.

## Verification

- Contract tests cover label and stroke sizes, default and authored paints,
  the palette for host themes, label ownership and placement, and the
  unchanged direct entry.
