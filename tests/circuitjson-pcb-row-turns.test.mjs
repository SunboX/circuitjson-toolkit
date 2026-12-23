import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonDocumentContext } from '../src/core/context/CircuitJsonDocumentContext.mjs'
import { PcbInteractionPrimitiveModel } from '../src/core/PcbInteractionPrimitiveModel.mjs'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'

const PLACES = { top: { x: 8, y: 10 }, bottom: { x: 22, y: 10 } }
const COUNTER_CLOCKWISE = -1
const CLOCKWISE = 1

/**
 * Creates an invented board with one part on each side. Every part has a pad
 * without a hole, a slotted pad next to it, and a text.
 * @param {string | null} software Program that the rows name.
 * @param {{ top: number, bottom: number }} angles Angle that the rows state by the side of their part.
 * @returns {object[]} CircuitJSON rows.
 */
function createBoard(software, angles) {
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
        ...['top', 'bottom'].flatMap((side) => {
            const { x, y } = PLACES[side]
            return [
                {
                    type: 'source_component',
                    source_component_id: 's_' + side,
                    ftype: 'simple_chip',
                    name: 'U_' + side
                },
                {
                    type: 'pcb_component',
                    pcb_component_id: 'c_' + side,
                    source_component_id: 's_' + side,
                    center: { x, y },
                    width: 4,
                    height: 2,
                    rotation: 30,
                    layer: side
                },
                {
                    type: 'pcb_smtpad',
                    pcb_smtpad_id: 'pad_' + side,
                    pcb_component_id: 'c_' + side,
                    shape: 'rotated_rect',
                    x,
                    y,
                    width: 4,
                    height: 1,
                    ccw_rotation: angles[side],
                    layer: side
                },
                {
                    type: 'pcb_plated_hole',
                    pcb_plated_hole_id: 'hole_' + side,
                    pcb_component_id: 'c_' + side,
                    shape: 'rotated_pill_hole_with_rect_pad',
                    hole_shape: 'rotated_pill',
                    pad_shape: 'rect',
                    hole_width: 1.4,
                    hole_height: 0.4,
                    rect_pad_width: 4,
                    rect_pad_height: 1,
                    rect_ccw_rotation: angles[side],
                    hole_ccw_rotation: angles[side],
                    x,
                    y: y + 6,
                    layers: ['top', 'bottom'],
                    port_hints: ['1']
                },
                {
                    type: 'pcb_silkscreen_text',
                    pcb_silkscreen_text_id: 'text_' + side,
                    pcb_component_id: 'c_' + side,
                    text: 'NEUTRAL',
                    anchor_position: { x, y: y - 6 },
                    anchor_alignment: 'center',
                    ccw_rotation: angles[side],
                    font_size: 1,
                    layer: side
                }
            ]
        })
    ]
}

/**
 * Returns the angles by which a drawing turns the items of one part.
 * @param {string} markup SVG markup.
 * @param {string} side Side of the part.
 * @returns {number[]} Angles of pad, drilled copper, slot, and text, from 0 to 360.
 */
function drawnAngles(markup, side) {
    const { x, y } = PLACES[side]
    return [
        ['pcb-smd-pad', y],
        ['pcb-via ', y + 6],
        ['pcb-via__hole', y + 6],
        ['pcb-silkscreen-text', y - 6]
    ].map(([name, itemY]) => {
        const match = markup.match(
            new RegExp(
                '<[a-z]+ class="[^"]*' +
                    name +
                    '[^>]*transform="rotate\\(([-\\d.]+) ' +
                    x +
                    ' ' +
                    itemY +
                    '\\)'
            )
        )
        return (((Number(match?.[1]) % 360) + 360) % 360) + 0
    })
}

/**
 * Asserts that clicks meet the pads of one part along their long side only.
 * @param {object | object[]} document Board to click on.
 * @param {string} side Side of the part.
 * @param {1 | -1} sense Sense in which the pads are turned by 30 degrees as seen from the top, on a board that counts `y` down.
 * @returns {void}
 */
function assertClicks(document, side, sense) {
    const { x, y } = PLACES[side]
    const reach = {
        x: 1.8 * Math.cos(Math.PI / 6),
        y: 1.8 * Math.sin(Math.PI / 6)
    }
    for (const [id, itemY] of [
        ['pad_', y],
        ['hole_', y + 6]
    ]) {
        const isHit = (direction) =>
            PcbInteractionPrimitiveModel.hitTest(
                document,
                { x: x + reach.x, y: itemY + direction * reach.y },
                { side, tolerance: 0 }
            ).some((hit) => JSON.stringify(hit).includes(id + side))
        assert.equal(isHit(sense), true, id + side)
        assert.equal(isHit(-sense), false, id + side)
    }
}

test('angles of KiCad boards count by the side of their part', () => {
    // A part turned by 30 degrees states 30 on the top and 330 on the bottom.
    const rows = createBoard('KiCad', { top: 30, bottom: 330 })
    const documents = [rows, CircuitJsonDocumentContext.prepare(rows)]

    for (const document of documents) {
        const markup = CircuitJsonPcbSvgRenderer.render(document)
        for (const side of ['top', 'bottom']) {
            assert.deepEqual(
                drawnAngles(markup, side),
                [330, 330, 330, 330],
                side
            )
            assertClicks(document, side, COUNTER_CLOCKWISE)
        }
    }
})

test('angles of Altium boards count clockwise on both sides', () => {
    const rows = createBoard('Altium Designer', { top: 30, bottom: 30 })
    const markup = CircuitJsonPcbSvgRenderer.render(rows)

    for (const side of ['top', 'bottom']) {
        assert.deepEqual(drawnAngles(markup, side), [30, 30, 30, 30], side)
        assertClicks(rows, side, CLOCKWISE)
    }
})

test('angles of all other boards count counter-clockwise on both sides', () => {
    // The board counts y up, so the direction towards y is the opposite one.
    const rows = createBoard(null, { top: 30, bottom: 30 })
    const model = PcbInteractionPrimitiveModel.build(rows)

    for (const side of ['top', 'bottom']) {
        const pad = model.primitives.find((row) => row.id === 'pad_' + side)
        assert.equal(pad.rotation, 30, side)
        assertClicks(rows, side, CLOCKWISE)
    }
    assert.match(
        CircuitJsonPcbSvgRenderer.render(rows),
        /class="pcb-pad [^>]*rotate\(-30 8 10\)/
    )
})

test('the source format of a document names the sense of its angles as well', () => {
    const rows = createBoard(null, { top: 30, bottom: 330 })
    for (const [format, angle] of [
        ['kicad', 330],
        ['altium', 30]
    ]) {
        const document = {
            schema: 'ecad-toolkit.document.v1',
            model: rows,
            source: { format }
        }
        const markup = CircuitJsonPcbSvgRenderer.render(document)
        assert.equal(drawnAngles(markup, 'top')[0], angle, format)
        assert.equal(drawnAngles(markup, 'bottom')[0], 330, format)
    }
})

test('pads turn with their part and texts by their own side', () => {
    const rows = createBoard('KiCad', { top: 30, bottom: 330 }).map((row) =>
        row.pcb_smtpad_id === 'pad_top' ||
        row.pcb_silkscreen_text_id === 'text_top'
            ? { ...row, layer: 'bottom' }
            : row
    )
    const [pad, , , text] = drawnAngles(
        CircuitJsonPcbSvgRenderer.render(rows),
        'top'
    )

    assert.equal(pad, 330)
    assert.equal(text, 30)
})

test('items without a part lie on the board as on the top', () => {
    const rows = createBoard('KiCad', { top: 30, bottom: 330 }).map(
        ({ pcb_component_id: owner, ...row }) =>
            row.type === 'pcb_component'
                ? { ...row, pcb_component_id: owner }
                : row
    )

    assert.deepEqual(
        drawnAngles(CircuitJsonPcbSvgRenderer.render(rows), 'top'),
        [330, 330, 330, 330]
    )
})

test('rows stay as they are and upright items keep their angle', () => {
    const rows = createBoard('KiCad', { top: 0, bottom: 0 })
    const before = structuredClone(rows)
    const { primitives } = PcbInteractionPrimitiveModel.build(rows)

    assert.deepEqual(rows, before)
    for (const primitive of primitives) {
        for (const key of ['rotation', 'holeRotation']) {
            assert.equal(Object.is(primitive[key], -0), false)
        }
    }
})
