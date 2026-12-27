import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonParser } from '../src/core/CircuitJsonParser.mjs'
import { SchematicSvgRenderer } from '../src/ui/SchematicSvgRenderer.mjs'

/**
 * Creates one invented rectangle.
 * @param {string} id Identifier.
 * @param {{ width: number | string, height: number | string }} size Width and height.
 * @param {number | string} [radius] Radius of the corners, or nothing.
 * @returns {object} CircuitJSON row.
 */
function rectangle(id, size, radius) {
    return {
        type: 'schematic_rect',
        schematic_rect_id: id,
        center: { x: 0, y: 0 },
        ...size,
        rotation: 0,
        stroke_width: 0.2,
        is_filled: false,
        ...(radius === undefined ? {} : { corner_radius: radius })
    }
}

/**
 * Reads the radii of all drawn rectangles.
 * @param {string} svg Drawing.
 * @returns {(string | undefined)[]}
 */
function radii(svg) {
    return [
        ...svg.matchAll(/<rect class="[^"]*schematic-shape--rect"[^>]*>/gu)
    ].map(([tag]) => tag.match(/ rx="([^"]*)"/u)?.[1])
}

test('schematic rectangles are drawn with the round corners that they state', () => {
    const size = { width: 10, height: 6 }
    const rows = [
        rectangle('round', size, 2),
        rectangle('text', size, '2mm'),
        rectangle('wide', size, 9),
        rectangle('tall', { width: 6, height: 10 }, 9),
        rectangle('sharp', size),
        rectangle('zero', size, 0),
        rectangle('negative', size, -1)
    ]
    const expected = ['2', '2', '3', '3', undefined, undefined, undefined]

    assert.deepEqual(radii(SchematicSvgRenderer.render(rows)), expected)
})

test('files keep the round corners of their schematic rectangles', () => {
    const rows = [rectangle('round', { width: 10, height: 6 }, 2)]
    const model = CircuitJsonParser.parseText(JSON.stringify(rows), {
        fileName: 'made.circuit.json'
    })

    assert.deepEqual(radii(SchematicSvgRenderer.render(model)), ['2'])
})
