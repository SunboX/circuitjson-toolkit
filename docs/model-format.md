# Model and envelope format

CircuitJSON Toolkit uses a standards-only CircuitJSON element array as its
shared model. Public parsers wrap that array in typed, clone-safe envelopes so
all ECAD toolkits return the same top-level shape.

## CircuitJSON model

`DocumentResult.model` is an immutable array of CircuitJSON `0.0.575`
elements:

```json
[
    {
        "type": "pcb_board",
        "pcb_board_id": "board_1",
        "center": { "x": 0, "y": 0 },
        "width": 50,
        "height": 30,
        "thickness": 1.6
    }
]
```

Every element must have a known non-empty `type` and satisfy its standard
field contract. Source toolkits may not add private element types, hidden
renderer graphs, array expando properties, or native records to this model.

Acceptance is defined over the serialized input contract of the pinned
`circuit-json@0.0.575` union and of every published version since `0.0.446`.
Files do not name the version they were written with, and files written between
two versions mix the rules of both. The versions are therefore merged field by
field:

- A field is required only if every version requires it.
- Values, variants, and limits of all versions are accepted.
- A field that one version does not know may be missing or hold anything in the
  element types that version does know, because that version accepts it so.
- Fields that no version knows are accepted, also in the element types the
  current version closes to them.

`spec/circuitjson-schema-snapshot.json` lists as `uncheckedRules` where upstream
has a rule between fields, or on a converted length, that the runtime does not
repeat. The browser runtime is generated from the merged contract
at development time and preserves required fields, unions, refinements,
pipelines, and transform rejection boundaries. Upstream random default IDs are
not materialized because doing so would make identical input nondeterministic;
an omitted random identity instead produces the
`CIRCUITJSON_UPSTREAM_DEFAULT_ID_OMITTED` warning and increments
`statistics.upstreamDefaultIdentityOmissions`.

## DocumentResult

`Parser.parse()` and `Parser.parseAsync()` return this exact enumerable shape:

```js
{
    schema: 'ecad-toolkit.document.v1',
    id: 'document-...',
    modelSchema: {
        name: 'circuit-json',
        version: '0.0.575'
    },
    model: [],
    source: {
        format: 'circuitjson',
        fileName: 'board.json',
        fileType: 'circuitjson'
    },
    extensions: {},
    assets: [],
    diagnostics: [],
    statistics: {}
}
```

`id` derives from normalized source identity rather than the complete payload.
The validated model is deeply immutable. A non-enumerable in-process proof lets
`CircuitJsonDocumentContext` reuse validation; structured cloning intentionally
drops that proof and the receiving process validates once.

For direct asynchronous requests, binary parser inputs, project entries, and
selected assets are captured before any progress callback or host yield.
Partial and shared-buffer views preserve only their exact visible range.
Worker-received request graphs are already process-owned by structured clone,
so the worker marks and reuses that boundary instead of making a second input
copy.

The `CircuitJsonParser` legacy array is mutable for migration-only metadata and
slot replacement, while every unchanged element graph is deeply immutable. If
a caller replaces an element slot, optimized consumers discard the proof-bound
shortcut and validate the replacement before use.

## Source extensions

CircuitJSON input has an empty extension map. `extensions: 'none'` also returns
exactly `{}` for every source format. When source-native facts are selected,
the document has one owned namespace:

```js
{
    altium: {
        $meta: {
            schema: 'ecad-toolkit.extension.v1',
            completeness: 'canonical',
            included: ['layers'],
            omitted: ['raw-records']
        },
        layers: []
    }
}
```

Extensions contain only explicitly selected native facts and references. They
must not duplicate the CircuitJSON model or keep a renamed renderer model.
Default parsing excludes raw/base64/full-payload graphs.

When a caller explicitly selects a native extension, the toolkit captures and
freezes that graph once under a distinct ceiling of 40,000,000 structured items
and 128 MiB of string or binary content. The ceiling is shared across the
selected namespace and applies equally after worker transfer. A document that
is rebuilt around parts of an adopted extension keeps these parts as they are,
and they still count toward the ceiling. Canonical
standalone documents allow the extension plus envelope overhead within fifty
million result values and 500 MB. Exact project envelopes allow eighty million
aggregate values and 512 MiB, while each document stays within fifty million
values and 500 MB and non-document project metadata stays within two million
values and 500 MB. Reused graphs are charged independently to each local scope,
and repeated accounting work is itself bounded by the aggregate project
budget. Oversized graphs are rejected; they are never truncated or partially
retained. Binary extension values remain byte-backed with their common
buffer/view type and are exposed as defensive copies, preserving mutation
isolation without expanding bytes into plain numeric arrays.

Supported pre-union CircuitJSON aliases may be projected through
`CircuitJsonDocument.normalizeModel()`. The copy-on-write form preserves exact
canonical identities; the owned form is for source toolkits before their one
validation/proof boundary. Table cell geometry, PCB artwork routes,
pad-clearance relations, courtyards, layer aliases, and stroke dashes are
derived structurally and never from a source filename or fixture identity.

### PCB text source fidelity

`pcb_note_text`, `pcb_fabrication_note_text`, and `pcb_silkscreen_text` retain
canonical upstream fields first. Source formats with independent width and
height, edge-center anchors, native layer names, or hidden-text state may add:

```js
{
    type: 'pcb_note_text',
    pcb_note_text_id: 'board_text_1',
    text: 'BOARD MARK',
    anchor_position: { x: 12.5, y: 4.25 },
    layer: 'bottom',
    ccw_rotation: 28,
    font_size: 1.2,
    font_width: 0.8,
    font_height: 1.2,
    stroke_width: 0.12,
    anchor_alignment: 'center',
    source_anchor_alignment: 'center_left',
    is_mirrored_from_top_view: true,
    is_hidden: false,
    source_layer: 'B.SilkS',
    source_type: 'gr_text'
}
```

The extension fields are validated and preserved through immutable document
preparation. Lengths accept the same numeric millimeter or unit-suffixed style
as canonical dimensions. `source_anchor_alignment` accepts all nine standard
anchor positions. The narrower upstream anchor on board and fabrication notes
must remain `center` or a corner; renderers use the source anchor when they
need the exact edge-center placement.

`font_width` and `font_height` are the size of capital letters, while `font_size`
alone is the size of a font. The board drawing gives letters exactly that size.
`source_layer` tells what a board note is: names of silkscreen and copper layers
make it part of the artwork on that layer, all other notes stay notes. Hidden
texts are kept in the rows and left out of the drawing.

These fields tell which [category of objects](api.md#pcb-interaction) a row belongs
to when its type alone does not. Any PCB row can state the first two:

- `source_layer` on notes and on drawings for the fabrication. Names of the
  silkscreen, the solder mask, the solder paste, and the courtyards count, such
  as `F.Mask` or `Bottom Overlay`.
- `source_type` on copper: `pad`, `track`, `via`, or `zone`. A pad with an
  unusual shape can be a `pcb_copper_pour`, and the ring of a via a `pcb_smtpad`.
  On other drawings `zone` marks an area that the source file fills by itself.
- `pcb_copper_pour_id` on a `pcb_trace` that is the edge of an area. It names the
  `pcb_copper_pour`, and the line goes with it.

## Assets and diagnostics

Assets have exact `id`, `kind`, `name`, `mediaType`, `byteLength`, `data`, and
`source` fields. `data` is `null`, a string, or a supported binary view.
`decodeAssets` controls whether no assets, metadata, or full payloads are
returned.

Schematic images are canonical model rows, not inline payload containers:

```js
{
    type: 'schematic_image',
    schematic_image_id: 'schematic_image_logo',
    asset_id: 'asset_logo',
    center: { x: 20, y: 10 },
    size: { width: 8, height: 4 },
    rotation: 0,
    opacity: 1,
    preserve_aspect_ratio: true,
    render_order: 0,
    source_name: 'logo.png'
}
```

The referenced ToolkitAsset uses `kind: 'schematic-image'`. Payload bytes live
only in `assets[].data` when `decodeAssets: 'full'`; metadata mode retains
`byteLength` and sets `data: null`.

Hierarchical child boxes use `schematic_sheet_symbol` with
`schematic_sheet_symbol_id`, `name`, optional `source_file_name`,
`center`, `width`, `height`, and standard stroke/fill fields. Child
`schematic_port` rows reference `schematic_sheet_symbol_id`.
`schematic_sheet` remains reserved for actual selectable document pages.

Since 1.4.34 a `schematic_rect` may state round corners as `corner_radius`, the
name that CircuitJSON has for rectangles of a board. The radius counts at most
as half of the shorter side. Readers that do not know the field draw sharp
corners.

`name` carries no position, so renderers generate one name label in the center
of the box. The optional boolean `show_label` controls that generated label,
with the same meaning it has on `schematic_component`:

- Absent or `true`: the renderer generates the centered name label.
- `false`: the renderer generates no label. A producer sets it when the
  document presents the name through its own rows, for example positioned
  `schematic_text` rows for the sheet name and file name, or when the source
  hides the name.

`name` and `source_file_name` stay available as data in both cases. Renderers
decide from this field alone and never compare `name` with text rows.

`schematic_component` names the rows that draw it through their
`schematic_component_id`. The renderer stands in only for what a document
leaves out:

- The box is generated unless the component owns graphics: `schematic_line`,
  `schematic_rect`, `schematic_box`, `schematic_circle`, `schematic_arc`,
  `schematic_path`, or `schematic_image`. `is_box_with_pins: true` always
  requests it.
- The centered name label is generated unless the component owns graphics,
  `schematic_text`, or `schematic_table` rows. Such rows present the name
  themselves or leave it out on purpose. `show_label: true` always requests
  the label and `show_label: false` always omits it.

Ports are no presentation rows. The renderer reads their standard fields:

- `display_pin_label` states the visible label, an empty string hides it.
  Without the field the port shows the name of its `source_port`.
- `side_of_component`, or else `facing_direction`, puts names inside the
  symbol and bare pin numbers beside the pin. Ports without both keep their
  label to the right.
- `distance_from_component_edge` is the pin length outside the symbol. It
  moves the label to the symbol edge and draws the pin of a generated box.

CircuitJSON fixes no physical scale for schematics. Labels without a
`font_size` follow the typical text height of the selected sheet, limited by
the distance between neighboring ports. Strokes, markers, and default dashes
without an authored size follow that label height. Lines and traces with a
`stroke_width` of zero count as lines without an authored width, while shapes
keep a zero width as a missing border.

Diagnostics have exact `code`, `severity`, `message`, `source`, `location`, and
`details` fields. Severity is `info`, `warning`, or `error`.

## ProjectResult

`ProjectLoader` returns:

```js
{
    schema: 'ecad-toolkit.project.v1',
    id: 'project-...',
    source: { format: 'circuitjson', entryNames: [] },
    documents: [],
    project: null,
    extensions: {},
    assets: [],
    diagnostics: [],
    statistics: {}
}
```

`documents` contains canonical `DocumentResult` objects. `project` is `null`
for a collection without project metadata or an exact descriptor with `id`,
`name`, `format`, `documentIds`, and `relationships`.

## Prepared contexts

`CircuitJsonDocumentContext.prepare(document, options)` accepts a document
envelope, bare CircuitJSON array, or an existing context. It validates a bare
or cloned input once and owns request-scoped element, relation, connectivity,
spatial, render, query, manufacturing, simulation, and scene-derived caches.
The `identifiers` index is a compact set-only view for membership checks and
clone boundaries that do not need duplicate element values.

Contexts can only be constructed by `prepare()`. Calling the exported class
constructor directly throws before reading caller input, so an arbitrary model
cannot be branded as validated and handed to a renderer, viewer, or app.

Serialized results never contain context caches, validation tokens, callbacks,
signals, workers, or caller source references.

## Shared drilled geometry

`CircuitJsonPcbHolePrimitiveModel` converts `pcb_hole` and `pcb_plated_hole`
rows into one source-neutral primitive. For `hole_with_polygon_pad`, the model
counts `pad_outline` from `x` and `y`, turns it by `ccw_rotation`, and measures
the outer width and height in the axes of the pad. Rows of KiCad documents that
do not state `pad_outline_origin: 'position'` hold points of the board instead.
Its global `bounds` remain global, and pill drill
`outer_width`/`outer_height`, rectangular-pad dimensions, and independent
`rect_ccw_rotation`/`hole_ccw_rotation` variants remain distinct. A drill with
`hole_offset_x` or `hole_offset_y` lies beside the center of its pad, counted along
the axes of the board; only then `holeX` and `holeY` state its center. In a
`hole_with_polygon_pad` this distance turns with `ccw_rotation`. `holeWidth`,
`holeHeight`, `holeDiameter`, `rotation`, and board-space `holeRotation` remain
available
separately. This lets every viewer consume the same canonical geometry without
format-specific repairs.

The angles of PCB primitives lead from `x` towards `y` of their board. That is
counter-clockwise for CircuitJSON, whose boards count `y` up. Rows of the KiCad
and Altium Designer toolkits count `y` down and keep the angles of their source:

| Rows from       | Parts on the top  | Parts on the bottom |
| --------------- | ----------------- | ------------------- |
| CircuitJSON     | counter-clockwise | counter-clockwise   |
| KiCad           | counter-clockwise | clockwise           |
| Altium Designer | clockwise         | clockwise           |

All senses are as seen from the top. Pads and holes follow the side of their
part, texts their own side, and items without a part count as on the top.
`source` holds the row with its original angle.

## Units and scene coordinates

CircuitJSON PCB positions and dimensions use millimeters. Canonical 3D scenes
use millimeters and `right-handed-z-up`. Scene assets are data records; loading
and runtime rendering remain explicit host responsibilities.
