# circuitjson-toolkit 1.4.15

The bill of materials names parts by their symbol, not by their kind.

CircuitJSON gives every part a kind such as `simple_chip` or `simple_resistor`. The bill
of materials showed it as the footprint of parts that have none, and placement files
stated it as the package of every part, even where the footprint was known.

## Bill of materials

- The footprint stays empty for a part without a footprint.
- A part without a part number is listed with the name of its symbol, taken from
  `symbol_name` of its `schematic_component`. Parts drawn from different symbols no longer
  share a row because their value is the same.
- An empty footprint or part number no longer hides the next field that has a text.

## Placement files

- The package is the `package`, `package_name`, or `footprint` of the part.
- The value is the one of the bill of materials. Parts that state it only as
  `display_value`, such as those of KiCad and Altium boards, had an empty value before.
  `frequency` and `voltage` count too.

## For hosts

- `sourceFtype`, `componentType`, and `componentIcon` of a row state the kind as before.

## Verification

- The complete package suite, formatting check, and packed-entrypoint checks gate the
  release.
