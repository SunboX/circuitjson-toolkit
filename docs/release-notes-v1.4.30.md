# circuitjson-toolkit 1.4.30

Copper areas stay on their own net where two nets state the same name.

## Nets of copper

A copper area may state both the id of its net and a name. Drawings, clicks, and selections took the
net with that name. They take the one that `source_net_id` or `pcb_net_id` refers to now.

This matters for boards from other formats. Their nets may have names that CircuitJSON does not
allow, so that `/A-B` and `/A_B` both become `A_B` there. The second net then gets a number, but its
areas still state `A_B`, and were drawn and selected as part of the first net.

## Compatibility

- Rows without an id, or with one that the board does not know, still go by the name.
- Models and drawings of all other boards are the same as in 1.4.29.
