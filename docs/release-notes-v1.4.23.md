# circuitjson-toolkit 1.4.23

Copper on deep inner layers stays inside of the board.

- CircuitJSON names eight inner layers. Rows of boards with more than ten copper layers, such as
  `inner9` or `inner12`, were read as `top`, so zones and tracks from the inside appeared on the
  upper side. They now share the name of the last layer that CircuitJSON knows, `inner8`.
- A port, a surface pad, or a via on such a layer made the whole board unreadable. These boards now
  open.
- Names such as `In3.Cu` count as inner layers too. They were read as `top`.

## Compatibility

- This applies where rows are adapted to the schema, for example with `extensions: 'full'`. The
  strict parser still reports unknown layers.
- All layers that the schema names stay as they are.
