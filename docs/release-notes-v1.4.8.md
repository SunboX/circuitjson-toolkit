# circuitjson-toolkit 1.4.8

Hierarchical sheet symbols can now tell the shared schematic renderer that
their name is already part of the document. Until now the renderer always
generated a centered name label, so a document that draws the sheet name
through its own text rows showed that name twice.

## `show_label` on `schematic_sheet_symbol`

- `schematic_sheet_symbol` accepts the optional boolean `show_label`, with the
  meaning it already has on `schematic_component`.
- `show_label: false` omits only the generated centered name label. The symbol
  group, its data attributes, and its body stay unchanged, and `name` and
  `source_file_name` remain available as data.
- A producer sets `show_label: false` when the document presents the name
  through its own rows, such as positioned `schematic_text` rows, or when the
  source hides the name.
- Rows without the field, or with `show_label: true`, render exactly as
  before. The renderer decides from the field alone and never compares the
  name with text rows.
- Validation rejects a `show_label` value that is not a boolean.

## Verification

- Contract tests cover both entry points of the shared renderer: the
  generated label for rows without the field, a single name for rows with
  authored label rows, unchanged bounds, and field validation.
