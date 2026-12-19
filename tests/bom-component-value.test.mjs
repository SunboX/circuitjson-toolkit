import assert from 'node:assert/strict'
import test from 'node:test'

import { CircuitJsonBomBuilder } from '../src/core/CircuitJsonBomBuilder.mjs'
import { CanonicalBomRows } from '../src/core/rendering/CanonicalBomRows.mjs'

/**
 * Builds one synthetic source component.
 * @param {string} name Component designator.
 * @param {Record<string, unknown>} fields Value fields.
 * @returns {object} Source component.
 */
function component(name, fields) {
    return {
        type: 'source_component',
        source_component_id: `source_${name}`,
        name,
        ftype: 'simple_chip',
        footprint: 'CHIP_SMALL',
        ...fields
    }
}

/**
 * Reduces BOM rows to their value and designators.
 * @param {object[]} rows BOM rows.
 * @returns {[string, string[]][]} Compact rows.
 */
function compact(rows) {
    return rows.map((row) => [row.value, row.designators])
}

test('BOM rows use display_value when no electrical field is set', () => {
    const model = [
        component('R3', { display_value: '4k7' }),
        component('R1', { display_value: ' 4k7 ' }),
        component('R2', { display_value: '10k' }),
        component('C1', { display_value: '100nF' }),
        component('J1', { display_value: '' }),
        component('J2', {})
    ]
    const expected = [
        ['4k7', ['R1', 'R3']],
        ['10k', ['R2']],
        ['100nF', ['C1']],
        ['', ['J1', 'J2']]
    ]

    assert.deepEqual(compact(CircuitJsonBomBuilder.build(model)), expected)
    // The canonical presentation only reorders these rows.
    assert.deepEqual(
        compact(CanonicalBomRows.build(model)).sort(),
        expected.sort()
    )
})

test('electrical fields stay the identity of a BOM row', () => {
    const model = [
        component('R1', { resistance: 1000, display_value: '1k' }),
        component('R2', { resistance: 1000, display_value: '1 kOhm' }),
        component('R3', { value: '1k', display_value: 'ignored' })
    ]

    assert.deepEqual(compact(CircuitJsonBomBuilder.build(model)), [
        ['1000', ['R1', 'R2']],
        ['1k', ['R3']]
    ])
})

test('an empty field does not hide the next value field', () => {
    const model = [
        component('R1', { value: '', resistance: 0, display_value: '0R' }),
        component('R2', { value: ' ', display_value: '22R' }),
        component('RV1', { display_value: '', display_max_resistance: '50k' })
    ]

    assert.deepEqual(compact(CircuitJsonBomBuilder.build(model)), [
        ['0', ['R1']],
        ['22R', ['R2']],
        ['50k', ['RV1']]
    ])
    assert.deepEqual(compact(CanonicalBomRows.build(model)).sort(), [
        ['0R', ['R1']],
        ['22R', ['R2']],
        ['50k', ['RV1']]
    ])
})
