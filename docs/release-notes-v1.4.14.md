# circuitjson-toolkit 1.4.14

Schematics of other programs are drawn the right way up.

CircuitJSON counts `y` up, SVG counts it down. The schematic drawing used the numbers as
they are, so sheets of tscircuit and other programs stood upside down: a supply symbol
at the upper edge was drawn at the lower one. Version 1.4.13 fixed the same for boards.

## Schematic drawings

- Sheets that count `y` up are turned over. Texts stay readable, and sides, anchors, and
  facing directions keep their meaning.
- This holds for `SchematicSvgRenderer` and `CircuitJsonSchematicSvgRenderer`.
- Documents that the KiCad and Altium Designer toolkits write count `y` down. Their
  drawings are the same as before, character by character.
- Cells of tables that state only their row and column got a place as if `y` pointed
  down. In documents that count up they now run down the page from the upper edge.
- An arc that states no direction runs along growing angles. The projection of legacy
  rows marks it with `legacy_direction_omitted`.

## For hosts

- The root element of a turned drawing states `data-schematic-y-sum`, the sum of a sheet
  `y` and its drawn `y`.
- `CircuitJsonSchematicSvgRenderer.drawnRows(rows, sum)` returns rows at their drawn
  places, for hosts that draw onto the picture. See [the API](api.md).
- The rows of the document stay in sheet coordinates.

## Verification

- A made-up sheet with a row of every drawn kind gives the same drawing in both
  directions of `y`.
- More than 2,000 sheets and symbol libraries of KiCad and Altium Designer gave the same
  drawings as with 1.4.13.
- The complete package suite, formatting check, and packed-entrypoint checks gate the
  release.
