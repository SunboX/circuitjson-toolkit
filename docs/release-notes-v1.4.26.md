# circuitjson-toolkit 1.4.26

Boards with very large copper areas can be opened and measured.

## Ceilings

- Boards of 70 MB and more hold up to thirty million values in their source model. They were
  rejected with `Canonical extension data is too large.` An extension may now hold 40,000,000
  instead of 8,000,000 items. Its ceiling of 128 MiB for text and binary content is the same.
- Worker results may hold 50,000,000 instead of 10,000,000 values and 500 MB instead of 250 MB.
  Projects may hold 80,000,000 instead of 16,000,000 values and 512 MiB instead of 256 MiB.
- Larger graphs are still rejected as a whole and never truncated.

## Distances

- Distances to copper areas with more than about 100,000 corners ended with
  `Maximum call stack size exceeded`. They are measured now.

## Compatibility

- Results of all documents that opened before are the same.
