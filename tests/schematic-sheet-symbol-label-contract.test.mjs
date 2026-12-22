import assert from 'node:assert/strict'
import test from 'node:test'

import { CircuitJsonDocument } from '../src/core/CircuitJsonDocument.mjs'
import { Parser } from '../src/core/Parser.mjs'
import { CircuitJsonSchematicSvgRenderer } from '../src/ui/CircuitJsonSchematicSvgRenderer.mjs'
import { SchematicSvgRenderer } from '../src/ui/SchematicSvgRenderer.mjs'

const SYMBOL_NAME = 'CHILD_BLOCK'
const SYMBOL_FILE_NAME = 'child-block.sheet'
const BODY_MARKUP =
    '<g class="schematic-sheet-symbol"' +
    ' data-schematic-sheet-symbol-id="schematic_sheet_symbol_child"' +
    ' data-source-file-name="child-block.sheet">' +
    '<rect class="schematic-sheet-symbol__body" x="4" y="6" width="12"' +
    ' height="8" stroke-width="0.2" stroke="#123456" fill="#ddeeff"' +
    ' stroke-dasharray="0.4 0.25"></rect>'
const LABEL_MARKUP =
    '<text class="schematic-sheet-symbol__label" x="10" y="10"' +
    ' text-anchor="middle" dominant-baseline="central">CHILD_BLOCK</text>'
// Rows of a toolkit whose sheets count `y` down the page.
const SOURCE = Object.freeze({
    type: 'source_project_metadata',
    software_used_string: 'KiCad'
})
const RENDERERS = Object.freeze([
    [
        'SchematicSvgRenderer',
        (model) => SchematicSvgRenderer.render([SOURCE, ...model])
    ],
    [
        'CircuitJsonSchematicSvgRenderer',
        (model) => CircuitJsonSchematicSvgRenderer.render([SOURCE, ...model])
    ]
])

/**
 * Builds one canonical hierarchical child-sheet symbol.
 * @param {Record<string, unknown>} [fields] Field overrides.
 * @returns {Record<string, unknown>} Sheet-symbol row.
 */
function sheetSymbol(fields = {}) {
    return {
        type: 'schematic_sheet_symbol',
        schematic_sheet_symbol_id: 'schematic_sheet_symbol_child',
        name: SYMBOL_NAME,
        source_file_name: SYMBOL_FILE_NAME,
        center: { x: 10, y: 10 },
        width: 12,
        height: 8,
        stroke_width: 0.2,
        color: '#123456',
        fill_color: '#ddeeff',
        is_filled: true,
        is_dashed: true,
        render_order: 1,
        ...fields
    }
}

/**
 * Builds the rows a document uses to draw the symbol name and file name
 * itself.
 * @returns {Record<string, unknown>[]} Authored label rows.
 */
function authoredLabels() {
    return [
        {
            type: 'schematic_text',
            schematic_text_id: 'schematic_text_child_name',
            text: SYMBOL_NAME,
            position: { x: 4, y: 5 }
        },
        {
            type: 'schematic_text',
            schematic_text_id: 'schematic_text_child_file',
            text: SYMBOL_FILE_NAME,
            position: { x: 4, y: 15 }
        }
    ]
}

/**
 * Counts the non-overlapping occurrences of one fragment.
 * @param {string} markup Markup to inspect.
 * @param {string} fragment Fragment to count.
 * @returns {number} Occurrence count.
 */
function occurrences(markup, fragment) {
    return markup.split(fragment).length - 1
}

test('sheet symbols without show_label keep the generated centered name', () => {
    for (const [rendererName, render] of RENDERERS) {
        const implicit = render([sheetSymbol()])
        const explicit = render([sheetSymbol({ show_label: true })])

        assert.equal(
            implicit.includes(BODY_MARKUP + LABEL_MARKUP + '</g>'),
            true,
            rendererName
        )
        assert.equal(occurrences(implicit, SYMBOL_NAME), 1, rendererName)
        assert.equal(explicit, implicit, rendererName)
    }
})

test('sheet symbols with authored labels render their name once', () => {
    for (const [rendererName, render] of RENDERERS) {
        const svg = render([
            sheetSymbol({ show_label: false }),
            ...authoredLabels()
        ])

        assert.equal(svg.includes(BODY_MARKUP + '</g>'), true, rendererName)
        assert.equal(
            svg.includes('schematic-sheet-symbol__label'),
            false,
            rendererName
        )
        assert.equal(
            svg.includes(
                '<text class="schematic-text" x="4" y="5">CHILD_BLOCK</text>'
            ),
            true,
            rendererName
        )
        assert.equal(occurrences(svg, SYMBOL_NAME), 1, rendererName)
        assert.equal(
            occurrences(svg, '>' + SYMBOL_FILE_NAME + '</text>'),
            1,
            rendererName
        )
    }
})

test('the generated sheet symbol label follows the field, not the text rows', () => {
    for (const [rendererName, render] of RENDERERS) {
        const svg = render([sheetSymbol(), ...authoredLabels()])

        assert.equal(
            svg.includes(BODY_MARKUP + LABEL_MARKUP + '</g>'),
            true,
            rendererName
        )
        assert.equal(occurrences(svg, SYMBOL_NAME), 2, rendererName)
    }
})

test('show_label is decided for every sheet symbol on its own', () => {
    for (const [rendererName, render] of RENDERERS) {
        const svg = render([
            sheetSymbol({ show_label: false }),
            sheetSymbol({
                schematic_sheet_symbol_id: 'schematic_sheet_symbol_other',
                name: 'OTHER_BLOCK',
                source_file_name: 'other-block.sheet',
                center: { x: 30, y: 10 },
                render_order: 2
            })
        ])

        assert.equal(svg.includes(BODY_MARKUP + '</g>'), true, rendererName)
        assert.equal(
            occurrences(svg, 'class="schematic-sheet-symbol__body"'),
            2,
            rendererName
        )
        assert.equal(
            occurrences(svg, 'class="schematic-sheet-symbol__label"'),
            1,
            rendererName
        )
        assert.equal(
            svg.includes(
                '<text class="schematic-sheet-symbol__label" x="30" y="10"' +
                    ' text-anchor="middle" dominant-baseline="central">' +
                    'OTHER_BLOCK</text>'
            ),
            true,
            rendererName
        )
        assert.equal(svg.includes(SYMBOL_NAME), false, rendererName)
    }
})

test('hiding the generated sheet symbol label keeps bounds and other markup', () => {
    for (const [rendererName, render] of RENDERERS) {
        const shown = render([sheetSymbol()])
        const hidden = render([sheetSymbol({ show_label: false })])

        assert.equal(occurrences(shown, LABEL_MARKUP), 1, rendererName)
        assert.equal(shown.replace(LABEL_MARKUP, ''), hidden, rendererName)
        assert.equal(
            hidden.match(/viewBox="([^"]+)"/u)[1],
            shown.match(/viewBox="([^"]+)"/u)[1],
            rendererName
        )
        assert.equal(hidden.includes(SYMBOL_NAME), false, rendererName)
    }
})

test('sheet symbol show_label is an optional boolean', () => {
    assert.equal(CircuitJsonDocument.isElement(sheetSymbol()), true)
    for (const value of [true, false]) {
        assert.equal(
            CircuitJsonDocument.isElement(sheetSymbol({ show_label: value })),
            true
        )
    }
    for (const value of ['false', 0, null, {}]) {
        assert.equal(
            CircuitJsonDocument.isElement(sheetSymbol({ show_label: value })),
            false
        )
    }
})

test('parsed documents carry show_label to the shared renderer', () => {
    const document = Parser.parse({
        fileName: 'hierarchy.circuitjson',
        data: JSON.stringify([
            SOURCE,
            sheetSymbol({ show_label: false }),
            ...authoredLabels()
        ])
    })
    const symbol = document.model.find(
        (element) => element.type === 'schematic_sheet_symbol'
    )
    const svg = SchematicSvgRenderer.render(document)

    assert.equal(symbol.show_label, false)
    assert.equal(svg.includes(BODY_MARKUP + '</g>'), true)
    assert.equal(svg.includes('schematic-sheet-symbol__label'), false)
    assert.equal(occurrences(svg, SYMBOL_NAME), 1)
})
