# circuitjson-toolkit 1.4.9

BOM rows now use the display label of a component when it carries no
electrical field. Until now such components had no value and all fell into one
row per footprint and part number, however different their labels were.

## Value of a BOM row

- `CircuitJsonBomBuilder` reads `value`, `resistance`, `capacitance`,
  `inductance`, `frequency`, and `voltage` as before. A component without any
  of them is grouped by `display_value`, or else by `display_resistance`,
  `display_capacitance`, `display_inductance`, or `display_max_resistance`.
- An empty string counts as a missing field, so it no longer hides the next
  one.
- Components with an electrical field keep their value and their group.
- `BomTableRenderer` resolves display labels through the same rule.

## Verification

- Tests cover components that only carry a display label, the precedence of
  electrical fields, and empty fields, for the builder and for the canonical
  presentation.
