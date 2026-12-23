# circuitjson-toolkit 1.4.28

Boards are drawn from raw CircuitJSON rows in about a third less time.

## Drawing

- With Node 22 the drawing of raw rows had been a third slower than in 1.0.17 since 1.1.0. It is
  faster than in 1.0.17 now. Drawings of prepared document contexts skip most of this work anyway.
- Rows are indexed and validated once for each drawing instead of twice.
- Rows that need no normalization are recognized without a table of property descriptors.
- The schema check compares fixed values such as the type and the shape first.
- Numbers with six decimals at most are written without rounding.

## Release checks

- The timing comparison works with every Node version and on every machine. Where the recorded
  times do not apply, it times the package and 1.0.17 in turns.

## Compatibility

- Models, drawings, and validation results are the same as in 1.4.26.
