# circuitjson-toolkit 1.4.34

Schematic rectangles can have round corners.

KiCad 10 draws the bodies of symbols with round corners. CircuitJSON has a radius for the corners of
rectangles on a board, but none for those of a schematic.

- A `schematic_rect` may state `corner_radius`, and `SchematicSvgRenderer` draws it with round
  corners. The radius counts at most as half of the shorter side.
- Readers that do not know the field draw sharp corners, as before.
- Rectangles without the field give the same drawing as before.
