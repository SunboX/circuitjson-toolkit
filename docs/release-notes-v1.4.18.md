# circuitjson-toolkit 1.4.18

The bill of materials knows the library entry of a part as a field of its own.

- A `source_component` may state the symbol or footprint that it comes from in
  `library_reference`. kicad-toolkit 1.3.31 and altium-toolkit 1.4.80 write it there. Until
  then they wrote it into `manufacturer_part_number`, and placement files listed the name of
  a footprint as the number of the manufacturer.
- The `source` of a row of the bill of materials takes `library_reference` for a part without
  a part number. Its rows therefore stay as they are.
- Placement rows state `manufacturerPartNumber` only for parts that have such a number.

## Compatibility

- Documents without `library_reference` give the same results as before.
