# circuitjson-toolkit 1.4.33

Clicks, area selection, and the board drawing agree on what an object is.

## Categories of objects

The option `hiddenObjects` names categories of board objects, such as `pads` or `silkscreen`. Until now
clicks and area selection each had their own idea of them, and the drawing had none.

- Area selection knows all categories. Before, it counted every drawing on the silkscreen and for the
  fabrication as a text, and it ignored `silkscreen`, `fabrication`, `solder-mask`, `solder-paste`,
  `courtyards`, and `keepouts`.
- Area selection leaves out the parts of a hidden side, as clicks do.
- Drilled pads belong to `pads`, and holes without copper around them to `holes`. Both were `vias`.
- Texts belong to `footprint-text` and to their layer. One hidden category is enough to hide them.
- The side of the part counts for `components-top` and `components-bottom`, no longer the side of the
  object. Courtyards, keepouts, and lines of notes disappear with their part as well.
- Notes and drawings for the fabrication go by the layer that they state in `source_layer`.
- Copper goes by `source_type`, if it states `pad`, `track`, `via`, or `zone`. A trace with a
  `pcb_copper_pour_id` is the edge of this area and belongs to `zones`.

## Board drawing

- Shapes name their categories in the attribute `data-pcb-objects`. A host that fades or hides objects
  by styles needs no rules of its own for what belongs together. The group of a drilled pad names those
  of the pad, so both fade as a whole and no copper shines through the hole.
- Everything else in the drawing stays as it is, so it looks the same.

[PCB interaction](api.md#pcb-interaction) lists all categories.
