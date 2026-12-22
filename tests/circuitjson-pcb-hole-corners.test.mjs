import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'
import { CircuitJsonPcbViaSvgRenderer } from '../src/ui/CircuitJsonPcbViaSvgRenderer.mjs'

/**
 * Draws an invented board with one drilled pad of 3 x 1 mm.
 * @param {object} fields Fields of the pad.
 * @returns {string} Drawn copper.
 */
function draw(fields) {
    const markup = CircuitJsonPcbSvgRenderer.render([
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
            shape: 'circular_hole_with_rect_pad',
            hole_shape: 'circle',
            pad_shape: 'rect',
            hole_diameter: 0.6,
            rect_pad_width: 3,
            rect_pad_height: 1,
            x: 5,
            y: 16,
            layers: ['top', 'bottom'],
            port_hints: ['1'],
            ...fields
        }
    ])
    return /<\w+ class="pcb-via [^>]*>/.exec(markup)?.[0] || ''
}

test('drilled pads show their round corners', () => {
    const copper = draw({ rect_border_radius: 0.25, rect_ccw_rotation: 30 })

    assert.match(copper, /pcb-via--rect" .* rx="0\.25" transform="rotate\(/)
})

test('round corners end at half of the shorter side', () => {
    assert.match(draw({ rect_border_radius: 0.5 }), / rx="0\.5"/)
    assert.match(draw({ rect_border_radius: 4 }), / rx="0\.5"/)
    assert.match(draw({ rect_border_radius: -1 }), / rx="0"/)
})

test('pads without a stated radius keep their corners', () => {
    assert.match(draw({}), / rx="0"/)
})

test('the corners of the copper are not those of its hole', () => {
    const markup = CircuitJsonPcbViaSvgRenderer.render({
        x: 5,
        y: 16,
        shape: 'rect',
        width: 3,
        height: 1,
        cornerRadius: 0.25,
        holeShape: 'rect',
        holeWidth: 0.6,
        holeHeight: 0.6
    })

    assert.match(markup, /class="pcb-via pcb-via--rect"[^>]* rx="0\.25"/)
    assert.match(markup, /class="pcb-via__hole [^>]* rx="0"/)
})
