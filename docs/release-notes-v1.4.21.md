# circuitjson-toolkit 1.4.21

Drilled pads are drawn with their round corners.

- `rect_border_radius` of a `pcb_plated_hole` rounds the corners of its copper. The board view
  ignored it and drew rectangles, also for oval pads whose rows state a rectangle with round ends.
- The radius ends at half of the shorter side. Holes keep their own shape.

## Compatibility

- Rows, primitives, and bounds are unchanged. Pads without a radius are drawn as before.
