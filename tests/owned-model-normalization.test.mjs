import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonDocument } from '../src/core/CircuitJsonDocument.mjs'

const POINTS = [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 1 }
]

/** Rows of earlier spellings with the fields that they come out with. */
const CASES = [
    [
        {
            type: 'pcb_silkscreen_path',
            pcb_silkscreen_path_id: 'silk_0',
            points: POINTS,
            layer: 'top',
            width: 0.12
        },
        ['type', 'pcb_silkscreen_path_id', 'layer', 'route', 'stroke_width']
    ],
    [
        {
            type: 'pcb_courtyard',
            pcb_courtyard_id: 'yard_0',
            pcb_component_id: 'part_0',
            layer: 'bottom',
            width: 4,
            height: 2
        },
        ['type', 'pcb_component_id', 'layer', 'pcb_courtyard_rect_id']
    ],
    [
        {
            type: 'pcb_courtyard_line',
            pcb_courtyard_line_id: 'yard_1',
            pcb_component_id: 'part_0',
            x1: 0,
            y1: 0,
            x2: 2,
            y2: 0,
            layer: 'top',
            width: 0.05
        },
        ['type', 'pcb_component_id', 'layer', 'outline']
    ],
    [
        {
            type: 'pcb_courtyard_path',
            pcb_courtyard_path_id: 'yard_2',
            route: POINTS,
            layer: 'top'
        },
        ['type', 'layer', 'outline']
    ],
    [
        {
            type: 'pcb_courtyard_outline',
            pcb_courtyard_outline_id: 'yard_3',
            pcb_component_id: 'part_0',
            path: POINTS,
            layer: 'top',
            width: 0.05
        },
        ['pcb_courtyard_outline_id', 'outline']
    ],
    [
        {
            type: 'pcb_via_clearance_error',
            pcb_via_clearance_error_id: 'fault_0',
            message: 'too close',
            pcb_via_ids: ['via_0', 'via_1']
        },
        ['pcb_error_id', 'error_type']
    ],
    [
        {
            type: 'pcb_pad_trace_clearance_error',
            pcb_pad_trace_clearance_error_id: 'fault_1',
            message: 'too close',
            pcb_smtpad_id: 'pad_0',
            pcb_trace_id: 'trace_0'
        },
        ['pcb_pad_id', 'error_type']
    ]
]

/** Spellings that no row of the current union has. */
const LEFT = {
    pcb_silkscreen_path: ['points', 'path', 'width'],
    pcb_courtyard_rect: ['pcb_courtyard_id'],
    pcb_courtyard_outline: [
        'pcb_courtyard_line_id',
        'pcb_courtyard_path_id',
        'x1',
        'route',
        'path',
        'width'
    ],
    pcb_via_clearance_error: ['pcb_via_clearance_error_id'],
    pcb_pad_trace_clearance_error: ['pcb_smtpad_id']
}

test('owned rows come out like copies of them', () => {
    const rows = CASES.map(([row]) => row)
    const before = JSON.stringify(rows)
    const copies = CircuitJsonDocument.normalizeModel(rows)
    assert.equal(JSON.stringify(rows), before)

    const model = structuredClone(rows)
    const owned = CircuitJsonDocument.normalizeModel(model, { owned: true })
    assert.equal(owned, model)
    assert.deepEqual(owned, copies)
    for (const [index, [, names]] of CASES.entries()) {
        const row = owned[index]
        for (const name of names) {
            assert.ok(Object.hasOwn(row, name), `${row.type} has ${name}`)
        }
        for (const name of LEFT[row.type]) {
            assert.ok(!Object.hasOwn(row, name), `${row.type} without ${name}`)
        }
    }
})

test('owned table cells take the place of the cells that they were', () => {
    const rows = [
        {
            type: 'schematic_table',
            schematic_table_id: 'table_0',
            anchor_position: { x: 0, y: 0 },
            anchor: 'top_left',
            column_widths: [2, 3],
            row_heights: [1, 1]
        },
        {
            type: 'schematic_table_cell',
            schematic_table_cell_id: 'cell_0',
            schematic_table_id: 'table_0',
            row: 1,
            column: 0,
            col_span: 2,
            text: 'made'
        }
    ]
    const copies = CircuitJsonDocument.normalizeModel(rows)
    const model = structuredClone(rows)
    const owned = CircuitJsonDocument.normalizeModel(model, { owned: true })
    assert.deepEqual(owned, copies)

    const cell = model[1]
    assert.deepEqual(
        [cell.start_row_index, cell.end_column_index, cell.width, cell.text],
        [1, 1, 5, 'made']
    )
    for (const name of ['row', 'column', 'col_span']) {
        assert.equal(Object.hasOwn(cell, name), false, name)
    }
})
