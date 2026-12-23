import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonPcbHolePrimitiveModel } from '../src/core/CircuitJsonPcbHolePrimitiveModel.mjs'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'

/**
 * Creates an invented board from y 0 to 20 with one drilled pad at 5, 16.
 * @param {object} fields Fields of the pad.
 * @param {string} [software] Program that wrote the rows. KiCad's y points down.
 * @returns {object[]} CircuitJSON rows.
 */
function createBoard(fields, software) {
    return [
        ...(software
            ? [
                  {
                      type: 'source_project_metadata',
                      software_used_string: software
                  }
              ]
            : []),
        {
            type: 'pcb_board',
            pcb_board_id: 'board_1',
            center: { x: 15, y: 10 },
            width: 30,
            height: 20
        },
        {
            type: 'pcb_plated_hole',
            pcb_plated_hole_id: 'hole_1',
            x: 5,
            y: 16,
            layers: ['top', 'bottom'],
            port_hints: ['1'],
            ...fields
        }
    ]
}

/** A pad with a round hole beside its middle. */
const ROUND = {
    shape: 'circular_hole_with_rect_pad',
    hole_shape: 'circle',
    pad_shape: 'rect',
    hole_diameter: 0.6,
    rect_pad_width: 3,
    rect_pad_height: 1,
    rect_ccw_rotation: 30,
    hole_offset_x: 1,
    hole_offset_y: 0.25
}

/**
 * Finds the drawn hole.
 * @param {string} markup Drawing.
 * @returns {string} Element.
 */
function drawnHole(markup) {
    return /<\w+ class="pcb-via__hole[^>]*>/.exec(markup)?.[0] || ''
}

test('shared hole geometry places drills beside the middle of their pad', () => {
    const pad = createBoard(ROUND)[1]
    const beside = CircuitJsonPcbHolePrimitiveModel.build(pad, pad)
    const centered = CircuitJsonPcbHolePrimitiveModel.build(
        { ...pad, hole_offset_x: 0, hole_offset_y: 0 },
        pad
    )

    // The offset counts along the axes of the board, not along those of the pad.
    assert.deepEqual([beside.holeX, beside.holeY], [6, 16.25])
    assert.deepEqual(beside.bounds, centered.bounds)
    assert.equal('holeX' in centered, false)
    assert.equal('holeY' in centered, false)
})

test('drawings show drills beside the middle of their pad', () => {
    const markup = CircuitJsonPcbSvgRenderer.render(createBoard(ROUND, 'KiCad'))

    assert.match(drawnHole(markup), / cx="6" cy="16\.25" r="0\.3"/)
    assert.match(markup, /class="pcb-via pcb-via--rect" x="3\.5" y="15\.5"/)
})

test('drills keep their place on boards that count y up', () => {
    const markup = CircuitJsonPcbSvgRenderer.render(createBoard(ROUND))

    // The board is turned over about its middle, y 10.
    assert.match(markup, /data-pcb-y-sum="20"/)
    assert.match(drawnHole(markup), / cx="6" cy="3\.75" r="0\.3"/)
})

test('slots turn by their own angle', () => {
    const slot = {
        ...ROUND,
        shape: 'rotated_pill_hole_with_rect_pad',
        hole_shape: 'rotated_pill',
        hole_diameter: undefined,
        hole_width: 1.2,
        hole_height: 0.6,
        hole_ccw_rotation: 70
    }

    // Both count counter-clockwise as seen from the top.
    assert.match(
        drawnHole(CircuitJsonPcbSvgRenderer.render(createBoard(slot, 'KiCad'))),
        /transform="rotate\(-70 6 16\.25\)"/
    )
    assert.match(
        drawnHole(CircuitJsonPcbSvgRenderer.render(createBoard(slot))),
        /transform="rotate\(-70 6 3\.75\)"/
    )
})
