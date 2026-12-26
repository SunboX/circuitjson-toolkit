<!--
SPDX-FileCopyrightText: 2026 André Fiedler
SPDX-License-Identifier: CC-BY-SA-4.0
-->

# Canonical API

Version 1.1.0 exposes one common API contract for `circuitjson-toolkit`,
`gerber-toolkit`, `altium-toolkit`, and `kicad-toolkit`. CircuitJSON is the
shared immutable model. Every common service accepts a canonical
`DocumentResult`, its `model` array, or a prepared `CircuitJsonDocumentContext`
unless a narrower input is stated below.

The 1.1.0 convergence is intentionally breaking. Use the canonical classes in
this document for new code. Thirty-seven previous CircuitJSON-specific classes
remain under `circuitjson-toolkit/extensions`; the three documented viewer
compatibility classes remain on the root. See [migration.md](migration.md).

### `SelfAdjustingComputation`

The root API exports the shared synchronous change-propagation runtime used by
ECAD Forge and reusable toolkit consumers. It records dynamic property reads
for stable named computations, maintains reverse reader lists, validates only
the traces reached from explicit changed roots, and replaces stale control-flow
dependencies after re-execution.

```js
import { SelfAdjustingComputation } from 'circuitjson-toolkit'

const runtime = new SelfAdjustingComputation()
const results = runtime.propagate(
    { locale: 'en', status: 'ready' },
    [['status']],
    [
        {
            name: 'status-label',
            computation: (state) => state.locale + ':' + state.status
        }
    ]
)
```

Computations must be synchronous and treat their tracked input as read-only.
`forget(name)` reclaims one trace, `clear()` reclaims the graph, and
`getStatistics()` exposes bounded trace counts. Plain objects and arrays are
traversed; non-plain objects are atomic identity dependencies unless the
constructor's `isAtomic(value, path)` option selects an earlier boundary.
Callers must supply conservative changed paths and test propagated results
against a fresh execution for the same input.

## Common conventions

### Document input

Parser calls use an input record:

```js
{
    fileName: 'board.json',
    data: string | ArrayBuffer | Uint8Array,
    assets?: object[]
}
```

`Parser.parse()` and `Parser.parseAsync()` return the exact
`ecad-toolkit.document.v1` envelope:

```js
{
    schema: 'ecad-toolkit.document.v1',
    id: 'document-...',
    modelSchema: { name: 'circuit-json', version: '0.0.575' },
    model: [],
    source: { format: 'circuitjson', fileName: 'board.json', fileType: 'circuitjson' },
    extensions: {},
    assets: [],
    diagnostics: [],
    statistics: {}
}
```

The shared fields have the same names and meanings in every source toolkit.
Source-only facts belong in `extensions.<format>` and are never discarded to
make the common shape smaller.

Validated source documents own selected extension values as one deeply
immutable, descriptor-safe snapshot. This uses a distinct 128 MiB payload and
40,000,000-item ceiling so large native renderer graphs do not inherit the
compact metadata limit. The shared worker protocol applies the same ownership
boundary after structured cloning. Canonical standalone documents retain a
50,000,000-value and 500 MB byte ceiling; exact multi-document projects use a
80,000,000-value and 512 MiB aggregate ceiling with independent 500 MB document
and project-metadata limits. Binary
values preserve their `ArrayBuffer`/typed-view shape behind defensive copy
access, so payload bytes do not inflate into one JavaScript number per byte.

### Errors

Public failures are `ToolkitError` instances. The stable serialized fields are
`name`, `message`, `code`, `category`, `format`, `source`, `details`, and
`cause`. `error.toJSON()` produces a clone-safe record. `ToolkitError.from()`
normalizes an unknown failure without invoking hostile accessors.

### Progress, cancellation, and workers

Asynchronous parser and project calls accept:

- `signal`: an `AbortSignal`;
- `onProgress(progress)`: ordered clone-safe progress rows;
- `worker`: `false`, `true`, or `'auto'`;
- `transferInput`: explicit permission to detach transferable caller input.

`worker: 'auto'` falls back to direct work only when worker construction is
unavailable. Protocol, post-message, parser, and runtime errors stay visible.
Worker and direct results have the same serialized shape.

Native hosts that ignore `WorkerOptions.type` are treated as unavailable. Their
classic worker is terminated during construction before input is posted, so
`worker: 'auto'` uses direct parsing. Explicit worker requests still fail.
Replaced or injected worker constructors retain their existing contract.

Requests waiting behind active worker work take ownership immediately after
admission. The default mode clones the exact binary graph into a private queue
snapshot and leaves caller buffers intact. `transferInput: true` detaches exact
transferable buffers at admission; partial views, resizable buffers, and
shared buffers are isolated without detaching unrelated caller bytes.

`retainSource` is exactly `'none' | 'reference'` and defaults to `'none'`.
`'reference'` is an in-process parser option: the returned document has a
non-enumerable `sourceReference` property whose value is the exact caller input
object. The toolkit neither freezes nor copies that caller object, and
serialization or structured cloning intentionally omits the reference.
`worker: true` rejects this mode because cross-thread caller identity cannot be
preserved; `worker: 'auto'` selects the direct path instead.

### Reusing work

Prepare a context once when several operations use the same document:

```js
const context = CircuitJsonDocumentContext.prepare(document, {
    indexes: ['elements', 'relations', 'connectivity', 'spatial']
})
```

Validation, indexes, render primitives, and other derived values are cached by
the context. Public outputs remain detached or immutable; a caller cannot
mutate later results through a returned object.

Hosts that receive a document from the platform structured-clone algorithm may
use the explicit provenance-aware entry point:

```js
const context = CircuitJsonDocumentContext.prepareStructuredClone(
    message.data,
    {
        indexes: ['elements', 'relations']
    }
)
```

`prepareStructuredClone()` has the same options, return type, validation,
ownership, limits, and derived-cache behavior as `prepare()`. It avoids
exception-driven raw-buffer brand checks for ordinary objects by relying on the
standard local prototypes guaranteed by a completed platform structured clone.
Use it only for the exact structured-cloned result (or a graph created entirely
by the toolkit after that boundary). Use `prepare()` for arbitrary caller-owned,
cross-realm, proxy-backed, or prototype-modified input. The general path keeps
intrinsic binary slots authoritative and preserves altered-prototype
`ArrayBuffer`, `SharedArrayBuffer`, typed-array, and `DataView` values.

To split model validation and extension sealing across host tasks, use the
cooperative equivalent:

```js
const context = await CircuitJsonDocumentContext.prepareStructuredCloneAsync(
    message.data,
    {
        indexes: ['elements', 'relations'],
        ownership: 'exclusive',
        yield: () => scheduler.yield()
    }
)
```

Stating an ownership is mandatory. `'exclusive'` transfers the exact platform
structured-clone graph destructively; the caller must relinquish all aliases
and shared-memory writers until the promise settles. The optional `yield`
callback is awaited after model validation and repeatedly between bounded
slices of record and dense-array traversal, Map/Set normalization, immutable
text accounting, binary copying and installation, and property locking. A
record may hold any number of properties within the extension limits; since
1.4.11 wide records are divided into slices like everything else.

A host that gets documents from its own parser worker can state
`ownership: 'received'` since 1.4.29. It then vouches for more: the graph is the
data of a message, its sender created the document with
`DocumentResult.createValidatedOwned()`, and nothing else changes or freezes any
part of it before the promise settles. Documents of one message may share parts.
The model and the retained source data are sealed in place on a single walk,
without a second look at their descriptors, without the extension limits for
their size, and without a copy of binary values, which takes about a third of
the time. The result is the same. Since 1.4.31 this includes the model, whose
elements the sender has validated: they are not validated again, so
`statistics.validationPasses` is 0, and no part of the work is longer than one
slice. A model with values that no validated model can have gets the complete
validation, which reports them. Source data that holds a `Map`, a `Set`, a
`Date`, a regular expression, shared memory, or a container inside of itself
gets the complete adoption.

Existing `CircuitJsonDocumentContext` inputs are already immutable and are
reused immediately without an ownership declaration. During a new transfer,
ordinary extension records retain their identity. Dense arrays are normalized
into clean arrays while retaining graph aliases and cycles, so non-clone hidden
properties cannot leave mutable state in the prepared context. Containers that
are frozen or sealed already cannot take normalized values and are adopted as
copies, including binary values that an earlier adoption protects.

Acquired records are closed for new properties. After the first pause that
follows the completion of a record, its descriptors are compared with what was
read from it, and the record is frozen, so only the records of one slice wait
at any time. This is not a transactional snapshot of retained aliases: a caller
that violates exclusive ownership can change a node before it is acquired, and
a rejected transfer may leave part of the graph locked. Without an injected
callback the method uses `scheduler.yield()` when available, then falls back to
a zero-delay host task. The promise resolves to the same prepared context
returned by the synchronous methods, including the same requested indexes and
cache behavior. Use `prepareStructuredClone()` for uninterrupted same-thread
adoption or `prepare()` for arbitrary caller-owned graphs.

## Root entrypoint

`circuitjson-toolkit` has an exact 18-class root. The 15 canonical classes are:

- `Parser`
- `ProjectLoader`
- `CircuitJsonDocumentContext`
- `PcbSvgRenderer`
- `SchematicSvgRenderer`
- `BomTableRenderer`
- `PcbInteractionIndex`
- `QueryService`
- `ManufacturingService`
- `SimulationService`
- `PcbScene3dBuilder`
- `PcbScene3dPreparator`
- `SelfAdjustingComputation`
- `ToolkitCapabilities`
- `ToolkitError`

`CircuitJsonDocument`, `CircuitJsonIndexer`, and `CircuitJsonUnits` remain
temporarily on the root for viewer compatibility. All other former root
exports are explicitly retained by `/extensions`.

### `CircuitJsonDocument.normalizeModel(model, options?)`

Projects supported pre-union aliases onto the canonical element union. The
default copy-on-write call preserves the exact input and element identities
when no projection is needed. `{ owned: true }` may update a toolkit-owned
mutable model in place before its single validation/proof pass. Elements that
lose an alias are replaced in it, so read them from the returned model.

The canonical union is the pinned upstream schema, merged with its earlier
versions, plus the source-neutral `schematic_image` and
`schematic_sheet_symbol` contracts. Use
`CircuitJsonElementValidator.knownElementTypes()` for the exact upstream
types, `canonicalElementTypes()` for all accepted types, and
`extensionElementTypes()` for the toolkit-owned additions.

Pinned PCB text rows may also retain the validated source-fidelity fields
`font_width`, `font_height`, `stroke_width`, `source_anchor_alignment`,
`is_hidden`, `source_layer`, `source_type`, and `source_text_kind`. Board note
rotation uses `ccw_rotation`; fabrication note mirroring uses `is_mirrored`.
Canonical upstream properties remain authoritative when they exist. In
particular, `pcb_note_text.anchor_alignment` keeps the narrower upstream enum,
while `source_anchor_alignment` can preserve the exact nine-position source
anchor for lossless rendering.

The projection covers legacy schematic table row/column/span geometry, PCB
artwork `points`/`width` paths, pad-clearance diagnostic relations, courtyard
line/path/polygon forms, outer-layer aliases, and retained stroke dash fields.
It derives geometry from the supplied data and does not recognize filenames,
fixtures, vendors, or application state.

### `CircuitJsonPcbHolePrimitiveModel.build(element, center)`

Normalizes circular, rectangular, pill, and polygon-plated holes for shared
rendering and interaction consumers. Polygon `pad_outline` points count from the
`x` and `y` of the row and turn with its `ccw_rotation`; the returned `points`
lie on the board. They determine rotation-local outer width and height; pill
drill width, height, diameter, and board-space rotation remain distinct from
outer-pad rotation. Legal
`outer_width`, `outer_height`, `rect_ccw_rotation`, and `hole_ccw_rotation`
variants are preserved. `holeX` and `holeY` state the center of a drill that
`hole_offset_x` and `hole_offset_y` move away from the center of its pad; they
are absent for all others. The distance counts along the axes of the board, and
for pads with a `pad_outline` it turns with `ccw_rotation`. The returned geometry includes the parsed rectangular
`cornerRadius`. Rotated rectangular bounds use the exact visible
rounded-rectangle support dimensions, with the effective radius clamped from
zero through half the smaller outer dimension. A zero radius therefore retains
sharp-rectangle bounds, while a half-minor-dimension radius has the same support
extent as a pill. Import this retained source-neutral helper from
`circuitjson-toolkit/extensions`.

Three more methods read and write the `pad_outline` of drilled pads:

- `canonicalRows(rows, { format })` rewrites outlines that earlier toolkits
  stated as points of the board. It changes only rows of documents from KiCad or
  Altium Designer that do not state `pad_outline_origin`, and returns the same
  list if there are none.
- `outlineFields(points, position)` builds `pad_outline` and
  `pad_outline_origin` from points of the board.
- `withUnturnedOutline(row)` returns a row whose outline lies as on the board and
  whose hole alone states the angle.

Packed release checks reject any missing or additional root export.

## Parser

Import from the root or `circuitjson-toolkit/parser`.

### `DocumentResult.createValidatedOwned(fields, runtime?)`

Creates the same validated `ecad-toolkit.document.v1` envelope as
`DocumentResult.createValidated(fields, runtime?)`, but adopts ordinary model
and extension graph nodes that the calling toolkit just constructed. The
model and retained extension nodes keep their identities and are validated and
deeply frozen in place. The envelope schema, parameters, source-reference
runtime option, and public return fields are unchanged. Binary payloads still
pass through the defensive binary-property boundary.

An extension graph may take over parts of a document that already exists, for
example when a document is rebuilt with other parameters. Frozen containers
that hold nothing but primitives, protected binary values, and further
containers of this kind are kept as they are, so an object that stands in
several places remains one object. Other frozen or sealed containers are
adopted as normalized copies. Kept containers count toward the extension
limits, and those of 1,024 items or more that an earlier adoption returned do so
without another look at their content.

This is a destructive ownership transfer for source-toolkit convergence
builders. Call it only when the complete ordinary graph is newly created,
mutable, has standard local built-ins, and is no longer shared with code that
expects to mutate it. Raw parser input, arbitrary caller objects, cross-realm
values, proxies, and prototype-modified graphs must use
`DocumentResult.createValidated()` instead. The method is exported from
`circuitjson-toolkit/parser`, not from the exact root surface.

`runtime.isTransferred: true` is for a document that the host sends to another
context at once, such as the result of a parser worker. The model is validated
and frozen as always, but the extension data stays open: it is neither walked,
nor limited, nor sealed here, because the receiver seals its copy. Do not keep
such a document in the context that created it.

### `Parser.parse(input, options?)`

Synchronously detects, decodes, validates, and returns one canonical document.
Synchronous calls reject `worker: true`.

### `Parser.parseAsync(input, options?)`

Asynchronous equivalent with progress, cancellation, and worker support.
Direct execution snapshots binary input windows and selected assets before the
first progress callback. A callback may mutate caller buffers without changing
the in-flight result. Worker inputs rely on the already isolated protocol copy
and are not copied again in the receiver.

### `Parser.tryParse(input, options?)`

Returns either `{ ok: true, value }` or
`{ ok: false, error, diagnostics }` instead of throwing a public parse failure.

### `Parser.supports(input)`

Performs bounded format detection and returns a boolean.

The parser subpath additionally exports `ParserWorkerClient`,
`ToolkitWorkerProtocol`, and the `TOOLKIT_WORKER_PROTOCOL` version constant for
hosts that own a custom worker lifecycle.

`ParserWorkerClient.fromWorkerUrl(url)` creates a lazy module-worker client
that privately owns its native worker and received result graphs. Native
message provenance avoids repeated binary brand probing on ordinary records;
all result shape, model, depth, count, and byte limits still apply. Shared and
resizable buffers remain isolated. `new ParserWorkerClient({ createWorker })`
continues to fully inspect custom-worker results, including genuine events
whose payloads an earlier listener may have changed. Replacing the host Worker
constructor also retains that defensive path.

### `ToolkitAsset.measure(asset)`

Returns the exact resident payload byte length without copying. Binary lengths
come from intrinsic platform slots and text uses a non-allocating UTF-8 scan.

### `ToolkitAsset.prepare(asset, options?)`

Accepts `mode: 'none' | 'metadata' | 'full'`. `none` validates and measures but
returns `null`; `metadata` returns canonical metadata with `data: null` and
makes no payload copy; `full` creates exactly one protected payload snapshot.
The optional `acceptPayload(byteLength, identity)` callback runs before payload
allocation. Accessors, custom prototypes, and hidden fields are rejected
without executing accessors. When `mediaType` is omitted, standard ECAD model,
image, JSON, PDF, and ZIP suffixes are inferred from `name`; an explicit
`mediaType` always wins. WRL and VRML resolve to `model/vrml`, while STEP and
STP resolve to `model/step`.

### `ToolkitAsset.prepareAll(assets, options?)`

Applies the same contract to an exact dense asset array. Privately branded
prepared assets are idempotent, so parser/project/result boundaries do not
copy a full payload again.

### `ParserWorkerClient` instance attempts

`client.parseAttempt(input, options?)` and
`client.loadProjectAttempt(entries, options?)` return `{ ok: true, value }` on
success or `{ ok: false, error, unavailable }` on failure. `unavailable` is true
only when that exact request's locally injected worker factory or construction
boundary fails. The authorization is consumed by that result and cannot be
replayed by throwing the returned error from another request.

Source toolkits can use these methods to implement `worker: 'auto'` without
hiding failures: fall back to direct execution only for `unavailable: true`;
input validation, post-message, remote parser, protocol, cancellation, queue,
disposed-client, and worker runtime failures all return `unavailable: false`.

## Projects

Import from the root or `circuitjson-toolkit/project`.

### `ProjectLoader.load(entries, options?)`

Synchronously loads a bounded dense array of `{ name, data, assets? }` entries
and returns an `ecad-toolkit.project.v1` envelope. Unsupported entries are
classified consistently; archive limits and duplicate paths are validated
before parsing.

Attached `entry.assets` payload bytes are included in `maxEntryBytes` and
`maxTotalBytes` before parsing in every decode mode. Direct and worker paths use
the same `ToolkitAsset` preparation and accounting pass.

The loader captures one bounded, known-field snapshot before callbacks, host
yields, or worker dispatch. `maxEntries` is enforced from the array length
before any entry record is inspected. Later caller mutation cannot change
classification, accounting, or direct/worker behavior, and unknown hidden or
symbol entry fields are ignored consistently.

### `ProjectLoader.loadAsync(entries, options?)`

Asynchronous equivalent with common progress, cancellation, and worker
behavior.

#### Progress within a document

A loader reports when it begins and after each document. With
`documentProgress: true` it also tells how far it is inside of a document. See
[Progress of a load](progress.md), which also describes `ProjectProgress` and
`WorkProgress` for loaders of source formats.

### `ProjectLoader.tryLoad(entries, options?)`

Returns a discriminated success or failure record without throwing public load
failures.

### `ProjectLoader.supports(entries)`

Returns whether the bounded entry collection contains supported project input.

### `ZipArchiveInspector.inspect(data, options?)`

Preflights bounded ZIP central and local records before inflation, including
exact local/central filename agreement. Entry rows
include `crc32`, compressed/uncompressed sizes, `localOffset`, and
`payloadOffset`; fixed local metadata must exactly match the central directory,
while data-descriptor fields must be zero or matching.
`maxCompressionRatio` compares total declared uncompressed member bytes with
total compressed member bytes, independent of ZIP comments or container
padding. Empty archives use ratio zero; a nonempty declared output with zero
compressed bytes is rejected as an infinite ratio.

### `ZipArchiveInspector.verifyExtractedBytes(entry, data)`

Checks the exact extracted byte length and CRC32 against an entry returned by
`inspect()`. It returns `true` or throws `ToolkitError` with
`ERR_ARCHIVE_INVALID` and expected/actual integrity details.

## Prepared document context

### `CircuitJsonDocumentContext.prepare(document, options?)`

Validates once and returns an immutable request-scoped context. `options.indexes`
may request `elements`, `identifiers`, `relations`, `connectivity`, and
`spatial` indexes. The compact `identifiers` index exposes an `elementsById`
set without duplicating the element graph.

The class constructor is not a public construction path. It throws before
observing caller input; use `prepare()` so every context carries a
validation-bound authority that downstream viewers and applications can trust.

### `CircuitJsonDocumentContext.prepareStructuredCloneAsync(input, options?)`

Cooperatively validates and adopts an exact platform structured-clone result.
`options.ownership` must be one of the literal strings `exclusive` and
`received`; both declare a destructive transfer and require the caller to
relinquish every alias and shared-memory writer until settlement. `received` is
for the data of a message whose sender created the document with
`DocumentResult.createValidatedOwned()`, so its source data is sealed without a
second inspection and without the extension limits for its size. `options.indexes`
accepts the same names as `prepare()`. `options.yield` may be an async or synchronous function; it is
awaited after model validation and between bounded slices of extension
adoption and sealing. If omitted, the runtime uses `scheduler.yield()` when
present or a zero-delay host task. The method returns a promise for the same
immutable context shape. An `exclusive` transfer enforces the same extension
limits as the uninterrupted path.

When `input` is already a `CircuitJsonDocumentContext`, the method performs no
transfer and reuses it immediately, so `options.ownership` is not required.
Transferred ordinary records are adopted in place; dense arrays are normalized
to clean arrays with aliases and cycles preserved. Frozen or sealed containers
are adopted as normalized copies.

Use this only at a provenance boundary that guarantees standard local
built-ins and ordinary enumerable string properties. Large strings, binary
payloads, wide records, dense arrays, and Map/Set values are processed across
cooperative pauses. Completed containers are locked along the way, before the
proof and envelope are sealed. Mutation before a node is acquired is outside the
exclusive-transfer contract and cannot be detected reliably; rejection can
leave a partially locked graph. Use `prepareStructuredClone()` for
uninterrupted same-thread adoption and `prepare()` for untrusted or otherwise
arbitrary caller graphs.

### `context.getIndex(name)` and `context.hasIndex(name)`

Access a prepared index or check its presence.

### `context.getOrCreateDerived(namespace, key, factory)`

Creates a derived value once per context and stable namespace/key pair. This is
the common extension point for services that need to share expensive work.

### `context.statistics`

Returns stable validation, index-build, and derived-build counters.

## Renderers

Import from the root or `circuitjson-toolkit/renderers`. Renderer output is
deterministic, local, and independent of DOM APIs.

### `PcbSvgRenderer.render(document, options?)`

Returns one SVG string. Common options include `side`, selected/hidden layers,
hidden object categories, viewport controls, and shared style controls.

Since 1.4.31 the texts of a copper group follow its shapes, so letters are not
covered by lines of the same side. Browsers also paint shapes much slower in a
new size when they follow many texts.

### `PcbSvgRenderer.renderLayers(document, options?)`

Returns `{ schema, items, diagnostics, statistics }`. Every item contains
`id`, `side`, `layerIds`, and `svg`. All layers share one primitive preparation.

### `SchematicSvgRenderer.render(document, options?)`

Returns one schematic SVG. Sheet selection and table/debug presentation use
the same option names across toolkits. Canonical `schematic_image` rows resolve
their exact `asset_id` from `document.assets`; full asset mode renders the
payload, while metadata-only or unresolved assets are omitted without a
placeholder. `schematic_sheet_symbol` renders a hierarchical child box and is
never treated as a selectable `schematic_sheet` page. Its `name` is drawn as a
generated label in the center of the box unless the row sets
`show_label: false`, which marks a name that the document draws through its
own rows or hides. Since 1.1.2, every primitive emits explicit SVG fill paint:
open arcs, polylines, and shapes use `fill="none"`; filled primitives keep
valid authored paint or fall back to `var(--schematic-fill-color, #f1d8bd)`.
Generic component and symbol bodies use the same fill variable plus
`var(--schematic-default-ink-color, #008aa3)` for their stroke.

Since 1.4.10, rows without an authored color never fall back to the black
default paint of SVG. They use these variables, each with a light fallback:

- `--schematic-default-ink-color`: lines, traces, junctions, outlines,
  tables, pins, and port terminals
- `--schematic-text-color`: texts and generated labels
- `--schematic-note-border-color`: outlines of `schematic_group` rows
- `--schematic-alert-color`: probes, debug objects, and diagnostics
- `--schematic-sheet-backdrop-fill` and `--schematic-sheet-backdrop-stroke`:
  the sheet

Authored colors stay literal in the drawing, texts included: a `stroke` or
`fill` attribute is an authored color unless it is `none` or starts with
`var(`. For hosts with a dark theme, one
`<style class="schematic-authored-palette">` inside the SVG repeats the
authored color of every such element as the custom property
`--schematic-authored-stroke` or `--schematic-authored-fill`. A host theme can
derive its own paint from it:

```css
[data-theme='dark']
    .schematic-svg--circuitjson
    [stroke]:not([stroke^='var('], [stroke='none']) {
    stroke: oklch(
        from var(--schematic-authored-stroke) calc(0.96 - 0.65 * l) c h
    );
}
```

Label heights, stroke widths, and marker sizes without an authored value
follow the sheet, see
[schematic rows](model-format.md#assets-and-diagnostics). The direct
`CircuitJsonSchematicSvgRenderer` extension entry keeps its fixed sizes and
its original markup.

### `BomTableRenderer.render(document, options?)`

Returns deterministic BOM HTML from standard source-component fields. Legacy
prepared row input is retained only as a compatibility path.

BOM rows group components by `value`, `resistance`, `capacitance`,
`inductance`, `frequency`, or `voltage`, whichever is the first that holds
text. Since 1.4.9, a component without any of these fields is grouped by its
`display_value` or the typed display fields, so parts that only carry a display
label no longer share one row. `CircuitJsonBomBuilder` from
`circuitjson-toolkit/extensions` applies the same rule.

The columns of a row state only what the document knows. `pattern` is the
`footprint`, `package`, or `package_name` of the part and stays empty without
one. `source` is its part number, since 1.4.18 the `library_reference` of the
part, or, since 1.4.15, the `symbol_name` of the `schematic_component` that
draws it. A `library_reference` names the symbol or footprint that a part comes
from, so the `manufacturerPartNumber` of a placement row never states it. The kind of a part, such as `simple_chip`,
stands in for neither; `sourceFtype`, `componentType`, and `componentIcon` state
it. The `package` of a placement row follows the same rule, and its `value` is
the one of the bill of materials.

The optional stylesheet is available at
`circuitjson-toolkit/styles/renderers.css`.

## PCB interaction

Import from the root or `circuitjson-toolkit/interaction`.

### `PcbInteractionIndex.create(document, options?)`

Creates a reusable exact interaction service. Common defaults are `side`,
`tolerance`, `hiddenLayers`, and `hiddenObjects`.

`hiddenObjects` lists categories of board objects that a host does not show:

| Category                              | Objects                                                             |
| ------------------------------------- | ------------------------------------------------------------------- |
| `components-top`, `components-bottom` | Everything that belongs to the parts on one side of the board       |
| `pads`, `tracks`, `zones`             | Copper; `pads` are also drilled ones                                |
| `vias`, `holes`                       | Vias, and holes without copper around them                          |
| `silkscreen`, `fabrication`           | Drawings on these layers; notes without a layer are for fabrication |
| `solder-mask`, `solder-paste`         | Openings of the mask, paste, and drawings on these layers           |
| `courtyards`, `keepouts`              | Areas that keep free                                                |
| `footprint-text`                      | Texts on every layer, except for the letters of dimensions          |
| `page`                                | Board and its cutouts                                               |

Other kinds of primitives, such as `thermal-spoke`, go by their own name.

An object can belong to several categories. A text of a part on the silkscreen
belongs to the parts of its side, to `silkscreen`, and to `footprint-text`, and
it is hidden as soon as one of them is. The side of the part counts, so a text
on the back of a part on the top is hidden together with that part.

Since 1.4.33 clicks, area selection, and the board drawing share these
categories. Every shape of a drawing names its own in the attribute
`data-pcb-objects`, separated by spaces, so a host can fade or hide the same
objects by styles:

```css
.pcb-svg [data-pcb-objects~='silkscreen'] {
    opacity: 0;
}
```

Pads and tracks without a part go without the attribute. Their classes `pcb-pad`
and `pcb-track` tell the same. The group of a drilled pad names the categories of
the pad, and the hole in it names `holes`. The ring and the hole of a via name
their own, and their group does not. Shapes of one kind only, such as `pcb-board`
or `pcb-ratsnest-line`, have a class instead.

### `index.hitTest(point, options?)`

Returns ordered exact hits after spatial broad-phase filtering. Every row uses
the common fields `elementId`, `primitiveId`, `kind`, `side`, `layerId`,
`bounds`, `distance`, `componentId`, `componentKey`, `netName`, `groupIds`, and
`source`.

Since 1.4.12 every PCB component has a `componentKey` of its own. It is the
reference as long as one component uses it, otherwise the `pcb_component_id`.
The `designator` of a component stays the reference in both cases. Hosts get
the same keys without building the primitives:

- `CircuitJsonPcbPrimitiveBuilder.resolveComponentKeys(pcbComponents,
sourceComponents?)` returns `{ key, reference }` for every component, in the
  given order.
- `CircuitJsonPcbPrimitiveBuilder.distinctComponentKeys(parts)` applies the
  rule to parts of other models. Each part states `reference` and `id`. Parts
  without an id, or with one that is taken, get a number: `M`, `M#2`, `M#3`.

Both are methods of the retained class in `circuitjson-toolkit/extensions`.

Copper belongs to the net that its `source_net_id` or `pcb_net_id` refers to.
Since 1.4.30 this is so for rows that state a name as well, since two nets may
share it. The name counts only where the board has no net with the id.

Hosts that need the primitives themselves get them from
`PcbInteractionPrimitiveModel` in `circuitjson-toolkit/extensions`:

- `PcbInteractionPrimitiveModel.build(document)` returns the bounds, layers,
  components, nets, primitives, anchors, and groups of a board, and its reports:
  `virtualLayers`, `diagnostics`, `airwires`, and `traceLengths`.
- `PcbInteractionPrimitiveModel.buildGeometry(document)`, since 1.4.29, returns
  the same model with empty reports and saves their preparation.

A `CircuitJsonDocumentContext` keeps both models. They are read-only and share
their parts with each other and with `PcbInteractionIndex`.

### `index.pick(point, options?)`

Returns the first exact hit or `null`.

### `index.selectBounds(bounds, options?)`

Returns the normalized selection bounds, center point, candidates, selected
candidate, component keys, and net names.

### `index.selectArea(bounds, options?)`

Returns the same normalized selection as `selectBounds`. `selectArea` is the
shared alias used by source toolkits.

### `index.selectionAt(point, options?)`

Returns point selection candidates and stable component-first/net-first
selection state.

### `index.snap(point, options?)`

Returns `{ snapped, point }` for the nearest prepared anchor inside tolerance.

### `index.resolveLayers()`

Returns clone-safe `{ physicalLayers, virtualLayers }`.

### `index.resolveDiagnosticFocus(diagnosticId)`

Returns `{ id, point, bounds, relatedPrimitiveIds }` or `null`.

`PcbSpatialIndex` is also exported from the interaction subpath for bounded,
immutable spatial record indexing.

## Queries

Import from the root or `circuitjson-toolkit/query`.

### `QueryService.create(document, options?)`

Returns a service bound to reusable element, relation, and connectivity
indexes.

### `service.query(request, options?)`

`request.select` is `components` or `nets`; `request.where` accepts `field`,
`pattern`, `match`, `flags`, and `caseSensitive`. The result is
`{ schema: 'ecad-toolkit.query.v1', items, diagnostics, statistics }`.

### `service.findComponents(criteria?, options?)`

Returns matching common component records.

### `service.findNets(criteria?, options?)`

Returns matching common net records.

### `service.traceConnectivity(request, options?)`

Returns ordered connectivity records from canonical source identifiers with
bounded traversal controls.

### `service.buildNetlist(options?)`

Returns a detached canonical query netlist.

### `service.statistics`

Reports validation, index, and netlist build counts.

## Manufacturing

Import from the root or `circuitjson-toolkit/manufacturing`.

### `ManufacturingService.inspect(document, options?)`

Returns `{ schema, placements, fabricationNotes, exports, diagnostics,
statistics }`.

### `ManufacturingService.listExports(document, options?)`

Returns availability rows for `fabrication-notes-json`, `pick-place-csv`, and
`routing-dsn`. An unavailable export remains discoverable with a reason.

### `ManufacturingService.export(document, request, options?)`

Builds a requested available export and returns
`{ fileName, mediaType, data: Uint8Array, diagnostics }`.

## Simulation

Import from the root or `circuitjson-toolkit/simulation`.

### `SimulationService.build(document, options?)`

Builds the common simulation description and capability status from canonical
simulation elements.

### `SimulationService.export(document, request, options?)`

Runs an explicitly injected engine or export adapter. No simulator, process,
filesystem, or network access is implicit. Unsupported analyses remain
discoverable and fail with `ERR_CAPABILITY_UNAVAILABLE` when invoked.

The previous `SpiceSimulationService` remains in `/extensions`.

## PCB 3D scene data

Import from the root or `circuitjson-toolkit/scene3d`.

### `PcbScene3dBuilder.build(document, options?)`

Synchronously returns a data-only `ecad-toolkit.scene3d.v1` scene in
millimeters, using a right-handed Z-up coordinate system. It performs no asset
I/O and has no Three.js dependency.

### `PcbScene3dPreparator.prepare(document, options?)`

Asynchronously builds the same canonical scene and resolves only explicitly
requested assets through `options.resolveAsset(request, { signal })`.
Prepared assets are immutable and safe to reuse. `signal` cancels outstanding
work; resolution and concurrency limits are bounded.

Runtime rendering belongs to `pcb-scene3d-viewer`, not this package.

## Capabilities

Import from the root or `circuitjson-toolkit/capabilities`.

### `ToolkitCapabilities.inventory()`

Returns fresh clone-safe rows in stable id order. Each row has `id`,
`category`, `operation`, `status`, `entrypoint`, `summary`, `reason`, `tested`,
and `documented`. See [capabilities.md](capabilities.md) for the full table.

## Extension API

`circuitjson-toolkit/extensions` exports exactly 37 retained noncanonical
1.0.17 symbols. This includes `CircuitJsonParser`, specialized CircuitJSON renderers,
manufacturing builders, archive utilities, selected-part export, and the SPICE
compatibility service. The exact migration mapping is generated from the
verified feature ledger in [migration.md](migration.md) and its split
[appendix pages](migration/root.md).

These helpers consume source-neutral CircuitJSON. Their ledger availability is
therefore `shared` or `derived` for every toolkit, never falsely
source-unavailable.

`CircuitJsonPcbSvgRenderer.renderSides(model, sides?)` is an extension-only
migration helper that renders several sides after one legacy primitive build.

### Direction of `y` in board drawings

CircuitJSON counts `y` up, SVG counts it down. Since 1.4.13 the board renderers turn
such boards over about the middle of their bounds. The root element states the sum
of both values, so that `boardY = sum - drawnY`:

```html
<svg class="pcb-svg" viewBox="..." data-pcb-y-sum="40"></svg>
```

Documents of the KiCad and Altium Designer toolkits keep the axes of their source
files, which count `y` down like SVG. They are recognized by the source format of the
document or by `source_project_metadata.software_used_string`, are drawn as they
count, and carry no such attribute.

Primitive models, hits, selection bounds, and all other data stay in board
coordinates. A host that maps the pointer to the board, or draws onto the picture,
converts with the attribute. The upper edge of an area at `y` with height `h` is drawn
at `sum - y - h`.

### Texts in board drawings

Both sides of a board are drawn as seen from the top. Since 1.4.16 a text is drawn the
way it reads on its own side, in the area it covers on the board:

- A text is mirrored as seen from the top when its row states `is_mirrored`, or
  `is_mirrored_from_top_view`. Without a statement it is mirrored on the bottom only.
- A mirrored text on the bottom is readable from below, so it is drawn readable. It runs
  to the west of a left anchor, so `text-anchor` is `end` there and `start` for a right one.
- A text that reads backwards on its own side, mirrored on the top or not mirrored on
  the bottom, is drawn backwards with `translate(...) scale(-1 1)`.

A host that turns the drawing of the bottom over mirrors every `<text>` where it stands:
around its anchor, with `start` and `end` exchanged.

### Direction of `y` in schematic drawings

Since 1.4.14 `SchematicSvgRenderer` and `CircuitJsonSchematicSvgRenderer` turn sheets
over that count `y` up. Documents of the KiCad and Altium Designer toolkits are
recognized as for boards and drawn as they count. A turned drawing states
`data-schematic-y-sum`, so that `sheetY = sum - drawnY`:

```html
<svg class="schematic-svg" viewBox="..." data-schematic-y-sum="0"></svg>
```

The sum is the height of a sheet that states its width and height, whose area runs from
0 to that height. Any other sheet turns about its origin, and the sum is 0.

- Positions and angles that count counter-clockwise (`ccw_rotation`, angles of arcs)
  are turned over. An arc without a direction runs along growing angles.
- `rotation` of texts and images turns clockwise on the page, whichever way `y`
  counts, and stays as it is. Texts are never mirrored.
- Anchors, sides, and facing directions describe the page as a reader sees it.
- The rows of a table run down the page. The projection of legacy table cells follows
  the direction in which the document counts.

`CircuitJsonSchematicSvgRenderer.drawnRows(rows, sum)` returns rows at the places where
the drawing shows them. A host that draws onto the picture passes the value of the
attribute, or `null` for a drawing without it, which returns the rows unchanged.
The input is not changed.

`CircuitJsonSchematicSvgRenderer.render()` takes the option `yAxis` (`'up'` or
`'down'`) for a prepared index that lacks the row naming its source.

## Testing API

`circuitjson-toolkit/testing` exports:

- `ToolkitContractFixtures`: small synthetic, source-format-specific fixtures;
- `ToolkitLoopbackWorker`: a real structured-clone/transfer loopback worker
  constructor for cross-toolkit worker parity tests;
- `runToolkitContract(adapter)`: the packed downstream conformance harness.

A source toolkit adapter supplies its package name, parser, project loader,
canonical services, capability inventory, and any native source fixture. The
harness verifies observable parser/project shapes, direct/worker equivalence,
context reuse, renderers, interaction, query, manufacturing, simulation, 3D
scene data, errors, and capability identifiers. Optional operations are invoked
according to their capability row: available statuses must return the
canonical shape, while `unavailable` must throw
`ERR_CAPABILITY_UNAVAILABLE`.

## Worker module

`circuitjson-toolkit/workers/parser.worker.mjs` implements
`ecad-toolkit.worker.v1` for both parser and project operations. Hosts normally
select it through `worker: true` or `worker: 'auto'`; importing the module
directly is reserved for custom worker construction.

## Package export map

The complete supported subpath list is:

```text
circuitjson-toolkit
circuitjson-toolkit/parser
circuitjson-toolkit/project
circuitjson-toolkit/renderers
circuitjson-toolkit/interaction
circuitjson-toolkit/query
circuitjson-toolkit/manufacturing
circuitjson-toolkit/simulation
circuitjson-toolkit/scene3d
circuitjson-toolkit/capabilities
circuitjson-toolkit/extensions
circuitjson-toolkit/testing
circuitjson-toolkit/workers/parser.worker.mjs
circuitjson-toolkit/styles/renderers.css
```

Worker payload preparation uses captured array/view brand checks before raw
buffer probes. Short strings are counted directly in UTF-8, including surrogate
pairs and replacement characters, without allocating encoded byte buffers.
Cross-realm buffers, changed prototypes, and bounded binary ownership retain
the same validation rules.
