import assert from 'node:assert/strict'
import test from 'node:test'

import { SchematicSvgRenderer } from '../src/ui/SchematicSvgRenderer.mjs'
import {
    component,
    elements,
    line,
    port,
    root,
    text,
    visibleArea
} from './helpers/schematic-drawing.mjs'

/**
 * Builds ports below each other on the left side of one component.
 * @param {number} pitch Distance between neighboring ports.
 * @param {number} [count] Number of ports.
 * @returns {Record<string, unknown>[]} Port rows.
 */
function portColumn(pitch, count = 4) {
    return Array.from({ length: count }, (_, index) =>
        port('P' + index, 'U1', {
            center: { x: -2, y: index * pitch },
            side_of_component: 'left'
        })
    ).flat()
}

test('schematic labels without a size follow the typical text height', () => {
    const svg = SchematicSvgRenderer.render([
        ...component('U1'),
        ...portColumn(20),
        text('A', { font_size: 10 }),
        text('B', { font_size: 10 }),
        text('C', { font_size: 10 }),
        text('TITLE', { font_size: 48 })
    ])

    assert.equal(root(svg)['font-size'], '10')
    for (const label of elements(svg, 'schematic-port__label')) {
        assert.equal(label['font-size'], undefined)
    }
})

test('schematic labels never grow over closely spaced neighbors', () => {
    const size = (pitch) =>
        root(
            SchematicSvgRenderer.render([
                ...component('U1'),
                ...portColumn(pitch),
                text('A', { font_size: 10 })
            ])
        )['font-size']

    assert.equal(size(20), '10')
    assert.equal(size(8), '8')
    // Below half the text height a label would be harder to read than a
    // slight overlap.
    assert.equal(size(2), '5')
})

test('schematic labels follow the pin spacing when no text states a size', () => {
    const svg = SchematicSvgRenderer.render([
        ...component('U1'),
        ...portColumn(0.2)
    ])

    assert.equal(root(svg)['font-size'], '0.18')
})

test('rows without visible text do not influence the label size', () => {
    const svg = SchematicSvgRenderer.render([
        ...component('U1'),
        text('A', { font_size: 2 }),
        text('EMPTY_1', { text: '', font_size: 40 }),
        text('EMPTY_2', { text: '', font_size: 40 })
    ])

    assert.equal(root(svg)['font-size'], '2')
})

test('each selected sheet is scaled by its own texts', () => {
    const sheet = (id, size) => [
        {
            type: 'schematic_sheet',
            schematic_sheet_id: id,
            name: id
        },
        text('TEXT_' + id, { schematic_sheet_id: id, font_size: size })
    ]
    const model = [...sheet('small', 2), ...sheet('large', 12)]

    for (const [sheetId, size] of [
        ['small', '2'],
        ['large', '12']
    ]) {
        assert.equal(
            root(SchematicSvgRenderer.render(model, { sheetId }))['font-size'],
            size
        )
    }
})

test('markers, strokes, and dashes share the scale of the labels', () => {
    const render = (size) =>
        SchematicSvgRenderer.render([
            ...component('U1'),
            ...port('A', 'U1', { center: { x: -2, y: 0 } }),
            text('A', { font_size: size }),
            line('dashed', { is_dashed: true }),
            {
                type: 'schematic_trace',
                schematic_trace_id: 'trace_1',
                edges: [{ from: { x: 0, y: 1 }, to: { x: 4, y: 1 } }],
                junctions: [{ x: 2, y: 1 }]
            }
        ])
    const small = render(1)
    const large = render(10)
    const read = (svg) => ({
        terminal: Number(elements(svg, 'schematic-port__terminal')[0].r),
        junction: Number(elements(svg, 'schematic-junction')[0].r),
        stroke: Number(elements(svg, 'schematic-wires')[0]['stroke-width']),
        dash: elements(svg, 'schematic-wire')
            .find((wire) => wire['stroke-dasharray'])
            ['stroke-dasharray'].split(' ')
            .map(Number)
    })

    assert.deepEqual(read(small), {
        terminal: 0.12,
        junction: 0.25,
        stroke: 0.1,
        dash: [0.4, 0.25]
    })
    assert.deepEqual(read(large), {
        terminal: 1.2,
        junction: 2.5,
        stroke: 1,
        dash: [4, 2.5]
    })
})

test('schematic content bounds hold labels at their drawn size', () => {
    const name = 'A_RATHER_LONG_PORT_NAME'
    const bounds = (size) =>
        visibleArea(
            SchematicSvgRenderer.render([
                ...component('U1', { size: { width: 4, height: 4 } }),
                ...port(name, 'U1', {
                    center: { x: -2, y: 0 },
                    side_of_component: 'left'
                }),
                text('A', { font_size: size })
            ])
        )

    const small = bounds(1)
    const large = bounds(10)
    assert.equal(large.maxX - large.minX > 10 * name.length * 0.5, true)
    assert.equal(large.maxX > small.maxX, true)
})
