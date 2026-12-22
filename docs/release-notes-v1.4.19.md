# circuitjson-toolkit 1.4.19

Holes beside the middle of their pad are drawn where they are drilled.

- `hole_offset_x` and `hole_offset_y` of a `pcb_plated_hole` lead from the middle of the pad to
  the hole, along the axes of the board. The board view ignored them and drew every hole in the
  middle of its pad.
- Slots turn by their own angle, `hole_ccw_rotation`. The board view gave them the angle of the
  pad.
- The primitives of such holes state the center of the drill as `holeX` and `holeY`.

## Compatibility

- Primitives of holes in the middle of their pad have the same fields as before, and their
  drawings are the same. `x`, `y`, and `bounds` are still those of the copper.
