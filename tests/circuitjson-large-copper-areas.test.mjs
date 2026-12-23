import assert from 'node:assert/strict'
import test from 'node:test'

import { CircuitJsonPcbCopperGeometry } from '../src/core/CircuitJsonPcbCopperGeometry.mjs'

// More corners than one function call may take arguments.
const CORNERS = 200_000

/**
 * Builds a round copper area with many corners around the origin.
 * @returns {object} Pad primitive.
 */
function createLargeArea() {
    return {
        kind: 'pad',
        shape: 'polygon',
        points: Array.from({ length: CORNERS }, (_, index) => {
            const angle = (index * 2 * Math.PI) / CORNERS
            return { x: 10 * Math.cos(angle), y: 10 * Math.sin(angle) }
        })
    }
}

/**
 * Checks a distance with room for rounding.
 * @param {number | null} actual Distance.
 * @param {number} expected Expected distance.
 * @returns {void}
 */
function assertDistance(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ${expected}`)
}

test('distances to copper areas with very many corners are measured', () => {
    const area = createLargeArea()
    const pads = [
        { kind: 'pad', shape: 'circle', x: 14, y: 0, width: 2, height: 2 },
        { kind: 'pad', shape: 'pill', x: 14, y: 0, width: 2, height: 1 },
        { kind: 'pad', shape: 'rect', x: 14, y: 0, width: 2, height: 1 }
    ]
    for (const pad of pads) {
        assertDistance(CircuitJsonPcbCopperGeometry.clearance(area, pad), 3)
        assertDistance(CircuitJsonPcbCopperGeometry.clearance(pad, area), 3)
        assert.equal(
            CircuitJsonPcbCopperGeometry.clearance(area, { ...pad, x: 2 }) <= 0,
            true
        )
    }
})
