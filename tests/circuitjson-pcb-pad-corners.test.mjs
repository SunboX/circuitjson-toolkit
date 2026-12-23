import assert from 'node:assert/strict'
import test from 'node:test'
import { PcbInteractionPrimitiveModel } from '../src/core/PcbInteractionPrimitiveModel.mjs'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'

/**
 * Creates an invented board with one pad of 4 x 2 mm.
 * @param {object} fields Fields of the pad.
 * @returns {object[]} CircuitJSON rows.
 */
function createBoard(fields) {
    return [
        { type: 'source_project_metadata', software_used_string: 'KiCad' },
        {
            type: 'pcb_board',
            pcb_board_id: 'board_1',
            center: { x: 10, y: 10 },
            width: 20,
            height: 20
        },
        {
            type: 'pcb_smtpad',
            pcb_smtpad_id: 'pad_1',
            shape: 'rect',
            x: 10,
            y: 10,
            width: 4,
            height: 2,
            layer: 'top',
            ...fields
        }
    ]
}

/**
 * Reads the corner radius of the drawn pad.
 * @param {object} fields Fields of the pad.
 * @returns {number} Radius in millimeters.
 */
function drawnRadius(fields) {
    const markup = CircuitJsonPcbSvgRenderer.render(createBoard(fields))
    const pad = /<rect class="pcb-pad [^>]*>/.exec(markup)?.[0]
    return Number(/ rx="([\d.]+)"/.exec(pad)?.[1])
}

/**
 * Tells whether a click right inside of the upper right corner meets the pad.
 * @param {object[]} rows CircuitJSON rows.
 * @param {number} inset Distance to both sides of the corner.
 * @returns {boolean}
 */
function hitsCorner(rows, inset) {
    return PcbInteractionPrimitiveModel.hitTest(
        rows,
        { x: 12 - inset, y: 9 + inset },
        { side: 'top', tolerance: 0 }
    ).some((hit) => JSON.stringify(hit).includes('pad_1'))
}

test('pads without round corners are drawn with sharp ones', () => {
    assert.equal(drawnRadius({}), 0)
    assert.equal(drawnRadius({ shape: 'rotated_rect', ccw_rotation: 30 }), 0)
    assert.equal(hitsCorner(createBoard({}), 0.01), true)
})

test('pads with round corners keep their radius', () => {
    assert.equal(drawnRadius({ corner_radius: 0.5 }), 0.5)
    assert.equal(drawnRadius({ rect_border_radius: 0.25 }), 0.25)
    assert.equal(drawnRadius({ shape: 'pill', radius: 1 }), 1)
    assert.equal(drawnRadius({ shape: 'pill' }), 1)
    assert.equal(drawnRadius({ shape: 'rounded_rect' }), 0.36)
})

test('clicks beside a round corner miss the pad', () => {
    // A corner of radius r ends r * (1 - 1 / sqrt(2)) before the sharp one.
    for (const fields of [
        { corner_radius: 0.8 },
        { shape: 'rotated_rect', ccw_rotation: 0, corner_radius: 0.8 },
        { rect_border_radius: 0.8 }
    ]) {
        const rows = createBoard(fields)
        assert.equal(hitsCorner(rows, 0.22), false)
        assert.equal(hitsCorner(rows, 0.25), true)
    }
})

test('clicks beside a round corner miss a drilled pad', () => {
    const [metadata, board] = createBoard({})
    const rows = [
        metadata,
        board,
        {
            type: 'pcb_plated_hole',
            pcb_plated_hole_id: 'pad_1',
            shape: 'circular_hole_with_rect_pad',
            hole_shape: 'circle',
            pad_shape: 'rect',
            hole_diameter: 0.6,
            rect_pad_width: 4,
            rect_pad_height: 2,
            rect_border_radius: 0.8,
            x: 10,
            y: 10,
            layers: ['top', 'bottom'],
            port_hints: ['1']
        }
    ]

    assert.equal(hitsCorner(rows, 0.22), false)
    assert.equal(hitsCorner(rows, 0.25), true)
})
