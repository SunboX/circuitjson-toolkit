# circuitjson-toolkit 1.4.17

Files of every `circuit-json` version from `0.0.446` to `0.0.575` open.

The toolkit checked files against `circuit-json@0.0.446` only. One row that newer versions
allow kept the whole file from opening, such as a silkscreen text that belongs to the board
and therefore names no part. tscircuit writes such rows today.

## Opening files

- Silkscreen texts, fabrication texts and paths, and 3D models may omit
  `pcb_component_id`.
- 105 element types and many fields and values that came later are accepted, among them
  the inner copper layers 7 and 8, the board material `flex`, polygons of solder paste, and
  keepouts with an outline.
- Everything that opened before opens as before. Files carry no version, so the rules of
  all 129 published versions are merged field by field. See
  [the model format](model-format.md).

## Boards

- Copper and texts on the inner layers 7 and 8 stay on their layer, and boards list up to
  10 copper layers instead of 8.
- Keepouts with an outline and polygons of solder paste are drawn.
- Element types without a drawing, such as `pcb_soldermask_opening` and `pcb_stiffener`,
  are kept in the model and not drawn.

## For hosts

- `modelSchema.version` of documents is `0.0.575`.
- `CircuitJsonElementValidator.schemaSnapshot()` has the new element types, and
  `variantSets()` has the new set `pcbCopperLayers`.

## Verification

- One sample of each of the 348 element variants of the current schema is accepted.
- The contracts of all 128 earlier versions add nothing to the merged contract any more.
- Checking a model of 240,000 rows takes as long as before.
- The complete package suite, formatting check, feature check, and packed-entrypoint
  checks gate the release.
