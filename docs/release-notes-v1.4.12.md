# circuitjson-toolkit 1.4.12

The parts of a board that share a reference can be told apart.

Logos, mounting holes, and footprints without a number often carry the same
reference, such as `REF**`. The board drawing named all of them by it, so a host
that highlighted one of them highlighted every one.

## Component keys

- Every PCB component has a `componentKey` of its own. It is the reference as
  long as one component uses it, otherwise the `pcb_component_id`. Boards without
  repeated references keep the keys they had.
- Pads, tracks, texts, and all other primitives of a component state the same key,
  and so do the ids and attributes of the drawing.
- The `designator` of a component stays the reference. Anchor lines show it, too.
- Components without an id, or with one that is used twice, are numbered in the
  order of the document: `M`, `M#2`, `M#3`. A reference that only one component
  uses is never taken by an id.

## For hosts

- `CircuitJsonPcbPrimitiveBuilder.resolveComponentKeys()` returns key and
  reference of all components without building the primitives.
- `CircuitJsonPcbPrimitiveBuilder.distinctComponentKeys()` applies the same rule to
  parts of other models.
- Hosts that look components up by the reference have to use the key where a
  reference is repeated.

## Verification

- Tests with made-up boards cover the keys of components, primitives, hits, and
  drawings, colliding and missing ids, and boards without repeated references.
- The complete package suite, formatting check, packed-entrypoint checks, and
  npm dry-run gate the release.
