# circuitjson-toolkit 1.4.24

Texts of the board itself appear on the drawing, and pads have the corners that their rows state.

## Texts

- Texts that belong to no part, `pcb_note_text`, were not drawn at all when they stood at an
  `anchor_position`, the only place that CircuitJSON knows for them. They now stand at their place,
  with their angle, side, size, and alignment.
- Rows that name their source layer are drawn as what they are: silkscreen texts as silkscreen,
  texts on outer and inner copper as copper of that layer, and all others as notes.
- Texts of several lines are drawn line by line instead of in one long line.
- `font_height` and `font_width` state the size of capital letters. Texts with these fields get
  letters of that height and width, and stand at the same height as in KiCad.
- `source_anchor_alignment` comes before `anchor_alignment`, which knows only five places for notes.
- Hidden texts, `is_hidden`, are no longer drawn.

## Pads

- Surface pads without a corner radius were drawn with round corners. They are sharp now.
- `rect_border_radius` counts for surface pads as well.
- Clicks beside the round corner of a pad no longer meet the pad.

## Compatibility

- Rows, 3D scenes, and manufacturing exports are unchanged.
- Primitives of texts have the new fields `letterHeight` and `letterWidth` when their rows state
  them. Notes on silkscreen and copper have the kinds `silkscreen_text` and `copper-text`.
