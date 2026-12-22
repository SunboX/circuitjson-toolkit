import assert from 'node:assert/strict'
import test from 'node:test'

import { CircuitJsonSchematicSvgRenderer } from '../src/ui/CircuitJsonSchematicSvgRenderer.mjs'
import { SchematicSvgRenderer } from '../src/ui/SchematicSvgRenderer.mjs'
import {
    component,
    elements,
    line,
    port,
    text
} from './helpers/schematic-drawing.mjs'

const INK = 'var(--schematic-default-ink-color, #008aa3)'
const TEXT = 'var(--schematic-text-color, #121b22)'
const NOTE = 'var(--schematic-note-border-color, #8a725c)'
const ALERT = 'var(--schematic-alert-color, #c43a68)'

/**
 * Reads the palette that announces the authored paints.
 * @param {string} svg Drawing markup.
 * @returns {string} Style rules or an empty string.
 */
function palette(svg) {
    return elements(svg, 'schematic-authored-palette')[0]?.text || ''
}

test('uncolored schematic rows use themeable paints instead of black', () => {
    const svg = SchematicSvgRenderer.render([
        ...component('U1'),
        ...port('A', 'U1', { center: { x: -2, y: 0 } }),
        text('A', {}),
        line('1'),
        {
            type: 'schematic_rect',
            schematic_rect_id: 'rect_1',
            center: { x: 8, y: 0 },
            width: 2,
            height: 2,
            is_filled: false
        },
        {
            type: 'schematic_sheet_symbol',
            schematic_sheet_symbol_id: 'sheet_symbol_1',
            name: 'CHILD',
            center: { x: 14, y: 0 },
            width: 4,
            height: 4
        }
    ])

    for (const className of ['schematic-wires', 'schematic-shapes']) {
        assert.equal(elements(svg, className)[0].stroke, INK, className)
    }
    for (const className of [
        'schematic-components',
        'schematic-ports',
        'schematic-sheet-symbols',
        'schematic-texts'
    ]) {
        assert.equal(elements(svg, className)[0].fill, TEXT, className)
        assert.equal(elements(svg, className)[0].stroke, undefined, className)
    }
    assert.equal(elements(svg, 'schematic-port__terminal')[0].fill, INK)
    assert.equal(elements(svg, 'schematic-sheet-symbol__body')[0].stroke, INK)
    assert.equal(palette(svg), '')
})

test('schematic groups, tables, and debug shapes are outlines', () => {
    const svg = SchematicSvgRenderer.render([
        text('A', {}),
        {
            type: 'schematic_group',
            schematic_group_id: 'group_1',
            name: 'GROUP',
            center: { x: 0, y: 0 },
            width: 10,
            height: 8
        },
        {
            type: 'schematic_table',
            schematic_table_id: 'table_1',
            anchor_position: { x: 0, y: 0 },
            column_widths: [4],
            row_heights: [2],
            border_width: 0.1,
            anchor: 'top_left'
        },
        {
            type: 'schematic_table_cell',
            schematic_table_cell_id: 'cell_1',
            schematic_table_id: 'table_1',
            start_row_index: 0,
            end_row_index: 0,
            start_column_index: 0,
            end_column_index: 0,
            text: 'CELL',
            center: { x: 2, y: 1 },
            width: 4,
            height: 2
        },
        ...['rect', 'line', 'point'].map((shape) => ({
            type: 'schematic_debug_object',
            schematic_debug_object_id: 'debug_' + shape,
            shape,
            label: shape,
            center: { x: 0, y: 0 },
            size: { width: 2, height: 2 },
            start: { x: 0, y: 0 },
            end: { x: 2, y: 2 }
        }))
    ])

    assert.deepEqual(
        ['fill', 'stroke'].map(
            (name) => elements(svg, 'schematic-group__bounds')[0][name]
        ),
        ['none', NOTE]
    )
    const outlines = (className, paint) => {
        const start = svg.indexOf('<g class="' + className + '"')
        const shapes = [
            ...svg
                .slice(start)
                .split(/<g class="schematic-(?!table|debug)/u)[0]
                .matchAll(/<(?:rect|line)\b[^>]*>/gu)
        ].map(([markup]) => markup)
        assert.equal(shapes.length > 0, true, className)
        for (const markup of shapes) {
            assert.equal(markup.includes(' fill="none"'), true, markup)
            assert.equal(markup.includes(`stroke="${paint}"`), true, markup)
        }
    }
    outlines('schematic-tables', INK)
    outlines('schematic-debug-objects', ALERT)
})

test('schematic texts show their authored color', () => {
    const svg = SchematicSvgRenderer.render([
        text('NAMED', { color: '#800000' }),
        text('PLAIN', {}),
        text('UNSAFE', { color: 'url(https://example.test/paint)' })
    ])
    const fills = Object.fromEntries(
        elements(svg, 'schematic-text').map((row) => [row.text, row.fill])
    )

    assert.deepEqual(fills, {
        NAMED: '#800000',
        PLAIN: undefined,
        UNSAFE: undefined
    })
    assert.equal(svg.includes('example.test'), false)
})

test('a host theme can derive paints from every authored color', () => {
    const svg = SchematicSvgRenderer.render([
        text('A', { color: '#800000' }),
        text('B', { color: '#800000' }),
        line('1', { color: 'rgb(0, 0, 128)' }),
        {
            type: 'schematic_rect',
            schematic_rect_id: 'rect_1',
            center: { x: 8, y: 0 },
            width: 2,
            height: 2,
            is_filled: true,
            color: 'none',
            fill_color: '#ffffb0'
        },
        line('2', { color: '#12 {} </style>' })
    ])
    const rule = (attribute, paint) =>
        `.schematic-svg--circuitjson [${attribute}="${paint}"]` +
        `{--schematic-authored-${attribute}:${paint}}`

    assert.equal(
        palette(svg),
        ['#800000', '#ffffb0', 'rgb(0, 0, 128)']
            .flatMap((paint) => [rule('stroke', paint), rule('fill', paint)])
            .join('')
    )
    // The drawing itself stays literal for hosts without a theme.
    assert.equal(elements(svg, 'schematic-wire')[0].stroke, 'rgb(0, 0, 128)')
    assert.equal((svg.match(/<\/style>/gu) || []).length, 1)
})

test('literal paints in the drawing are always authored ones', () => {
    const svg = SchematicSvgRenderer.render([
        ...component('U1'),
        ...port('A', 'U1', {
            center: { x: -3, y: 0 },
            side_of_component: 'left',
            distance_from_component_edge: 1
        }),
        text('A', { color: '#800000' }),
        line('1', { color: '#000080' }),
        line('2'),
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            edges: [{ from: { x: 0, y: 1 }, to: { x: 4, y: 1 } }],
            junctions: [{ x: 2, y: 1 }]
        },
        {
            type: 'schematic_group',
            schematic_group_id: 'group_1',
            name: 'GROUP',
            center: { x: 0, y: 0 },
            width: 10,
            height: 8
        },
        {
            type: 'schematic_voltage_probe',
            schematic_voltage_probe_id: 'probe_1',
            schematic_trace_id: 'trace_1',
            position: { x: 1, y: 1 },
            name: 'TP'
        },
        {
            type: 'schematic_debug_object',
            schematic_debug_object_id: 'debug_1',
            shape: 'rect',
            label: 'DEBUG',
            center: { x: 0, y: 0 },
            size: { width: 2, height: 2 }
        }
    ])
    const literal = [...svg.matchAll(/ (?:stroke|fill)="([^"]*)"/gu)]
        .map(([, paint]) => paint)
        .filter((paint) => paint !== 'none' && !paint.startsWith('var('))

    assert.deepEqual(literal.sort(), ['#000080', '#800000'])
})

test('a line without a usable width takes the default of the drawing', () => {
    const svg = SchematicSvgRenderer.render([
        text('A', { font_size: 10 }),
        line('thin', { stroke_width: 0, color: '#112233' }),
        line('wide', { stroke_width: 3 }),
        {
            type: 'schematic_rect',
            schematic_rect_id: 'rect_frameless',
            center: { x: 8, y: 0 },
            width: 2,
            height: 2,
            stroke_width: 0,
            is_filled: true
        }
    ])

    assert.deepEqual(
        elements(svg, 'schematic-wire').map((wire) => wire['stroke-width']),
        [undefined, '3']
    )
    assert.equal(elements(svg, 'schematic-wires')[0]['stroke-width'], '1')
    // A frame that states no border stays without one.
    assert.equal(/<rect [^>]*stroke-width="0"/u.test(svg), true)
})

test('authored line colors stay visible on top of their trace', () => {
    const svg = SchematicSvgRenderer.render([
        line('wire', { color: '#000080' }),
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            edges: [{ from: { x: 0, y: 0 }, to: { x: 4, y: 0 } }],
            junctions: []
        }
    ])

    assert.deepEqual(
        elements(svg, 'schematic-wire').map((wire) => wire.stroke),
        [undefined, '#000080']
    )
})

test('filled shapes never hide the lines drawn on them', () => {
    const svg = SchematicSvgRenderer.render([
        line('inner', { color: '#000080' }),
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            edges: [{ from: { x: 0, y: 1 }, to: { x: 4, y: 1 } }],
            junctions: [{ x: 2, y: 1 }]
        },
        ...['rect', 'circle'].map((shape) => ({
            type: 'schematic_' + shape,
            ['schematic_' + shape + '_id']: shape + '_1',
            center: { x: 2, y: 0 },
            width: 10,
            height: 10,
            radius: 6,
            is_filled: true,
            fill_color: '#ffffb0'
        }))
    ])
    const lastShape = svg.lastIndexOf('class="schematic-shape ')

    assert.equal(lastShape > 0, true)
    assert.equal(svg.indexOf('class="schematic-wire"') > lastShape, true)
    assert.equal(svg.indexOf('class="schematic-junction"') > lastShape, true)
})

test('schematic junctions tell connected traces from crossing ones', () => {
    const svg = SchematicSvgRenderer.render([
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            edges: [
                { from: { x: 0, y: 0 }, to: { x: 4, y: 0 } },
                { from: { x: 2, y: 0 }, to: { x: 2, y: 3 } }
            ],
            junctions: [{ x: 2, y: 0 }]
        }
    ])
    const junctions = elements(svg, 'schematic-junction')

    assert.equal(junctions.length, 1)
    assert.deepEqual(
        [junctions[0].cx, junctions[0].cy, junctions[0].fill],
        ['2', '0', INK]
    )
})

test('the direct legacy entry keeps its original schematic markup', () => {
    const svg = CircuitJsonSchematicSvgRenderer.render([
        {
            type: 'source_project_metadata',
            software_used_string: 'KiCad'
        },
        {
            type: 'source_component',
            source_component_id: 'source_u1',
            name: 'U1',
            ftype: 'simple_chip'
        },
        {
            type: 'schematic_component',
            schematic_component_id: 'drawn_u1',
            source_component_id: 'source_u1',
            center: { x: 0, y: 0 },
            size: { width: 4, height: 2 }
        },
        text('1', {
            schematic_component_id: 'drawn_u1',
            text: 'U1',
            position: { x: 0, y: -2 },
            color: '#800000',
            font_size: 10
        }),
        text('2', { text: 'first\nsecond', position: { x: 4, y: 4 } }),
        {
            type: 'schematic_port',
            schematic_port_id: 'port_1',
            source_port_id: 'source_port_1',
            center: { x: -2, y: 0 },
            name: 'IN',
            display_pin_label: 'ENABLE',
            side_of_component: 'left'
        },
        line('1', { stroke_width: 0, is_dashed: true }),
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            edges: [{ from: { x: 0, y: 1 }, to: { x: 4, y: 1 } }],
            junctions: [{ x: 2, y: 1 }]
        },
        {
            type: 'schematic_group',
            schematic_group_id: 'group_1',
            center: { x: 0, y: 0 },
            width: 8,
            height: 6
        },
        {
            type: 'schematic_voltage_probe',
            schematic_voltage_probe_id: 'probe_1',
            schematic_trace_id: 'trace_1',
            position: { x: 1, y: 1 },
            name: 'TP'
        }
    ])

    assert.equal(
        svg,
        [
            '<svg class="schematic-svg schematic-svg--circuitjson" xmlns="http://www.w3.org/2000/svg" role="img" viewBox="-11.2 -11.2 22.4 22.4">',
            '<rect class="sheet-backdrop schematic-sheet" x="-10" y="-10" width="20" height="20"></rect>',
            '<g class="schematic-components"><g class="schematic-component" data-component-key="U1" data-schematic-component-id="drawn_u1">',
            '<rect class="schematic-component__body" fill="var(--schematic-fill-color, #f1d8bd)" stroke="var(--schematic-default-ink-color, #008aa3)" x="-2" y="-1" width="4" height="2"></rect>',
            '<text class="schematic-component__label" x="0" y="0" text-anchor="middle" dominant-baseline="central">U1</text></g></g>',
            '<g class="schematic-groups"><g class="schematic-group" data-schematic-group-id="group_1">',
            '<rect class="schematic-group__bounds" x="-4" y="-3" width="8" height="6"></rect>',
            '<text class="schematic-group__label" x="0" y="0" text-anchor="middle" dominant-baseline="central">group_1</text></g></g>',
            '<g class="schematic-wires"><line class="schematic-wire" x1="0" y1="0" x2="4" y2="0" stroke-width="0" fill="none" stroke-dasharray="0.4 0.25"></line>',
            '<line class="schematic-wire" x1="0" y1="1" x2="4" y2="1" fill="none"></line></g>',
            '<g class="schematic-ports"><g class="schematic-port" data-schematic-port-id="port_1" data-facing-direction="" data-source-port-id="source_port_1">',
            '<circle class="schematic-port__terminal" cx="-2" cy="0" r="0.35"></circle>',
            '<text class="schematic-port__label" x="-1.3" y="0" dominant-baseline="central">IN</text></g></g>',
            '<g class="schematic-texts"><text class="schematic-text" x="0" y="-2" font-size="10">U1</text>',
            '<text class="schematic-text" x="4" y="4">first\nsecond</text></g>',
            '<g class="schematic-probes"><g class="schematic-probe" data-schematic-probe-id="probe_1">',
            '<circle cx="1" cy="1" r="0.45"></circle><text x="1.65" y="1" dominant-baseline="central">TP</text></g></g></svg>'
        ].join('')
    )
})
