import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonElementValidator } from '../src/core/CircuitJsonElementValidator.mjs'

const CONTAINER_ERROR = /only primitives, plain objects and arrays/u
const ACCESSOR_ERROR = /only data properties/u
const SHAPE_ERROR = /dense arrays and enumerable string-keyed properties/u
const CYCLE_ERROR = /must not contain cycles/u

/**
 * Creates one neutral element with an arbitrary additional value.
 * @param {unknown} value Additional value.
 * @returns {Record<string, unknown>} Fake source net.
 */
function createElement(value) {
    return {
        type: 'source_net',
        source_net_id: 'source_net_0',
        name: 'NET',
        member_source_group_ids: [],
        value
    }
}

/**
 * Validates and locks a model with one element.
 * @param {unknown} value Additional value of the element.
 * @returns {{ element: Record<string, any>, errors: string[], model: object[] }} Validation result.
 */
function validate(value) {
    const element = createElement(value)
    const model = [element]
    const errors = CircuitJsonElementValidator.validateModel(model, {
        freeze: true
    })
    return { element, errors, model }
}

test('a valid model is locked down to its smallest containers', () => {
    const shared = { x: 1, y: 2 }
    const wide = Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [`field${index}`, index])
    )
    const { element, errors, model } = validate({
        empty: [{}, []],
        points: [shared, shared, { x: 3, y: 4 }],
        wide: [wide, wide]
    })

    assert.deepEqual(errors, [])
    for (const container of [
        model,
        element,
        element.value,
        element.value.points,
        element.value.points[2],
        element.value.empty[0],
        element.value.empty[1],
        shared,
        wide
    ]) {
        assert.equal(Object.isFrozen(container), true)
    }
})

test('unsupported values are reported at every size and position', () => {
    const wideRecord = (extra) => ({
        ...Object.fromEntries(
            Array.from({ length: 20 }, (_, index) => [`field${index}`, index])
        ),
        ...extra
    })
    const accessor = (target) =>
        Object.defineProperty(target, 'late', {
            enumerable: true,
            get: () => assert.fail('accessors must not run')
        })
    const cycle = { nested: { list: [] } }
    cycle.nested.list.push(cycle)

    for (const [value, expected] of [
        [() => 1, CONTAINER_ERROR],
        [[1, () => 1], CONTAINER_ERROR],
        [wideRecord({ late: () => 1 }), CONTAINER_ERROR],
        [{ at: new Date(0) }, CONTAINER_ERROR],
        [[{}, new Map()], CONTAINER_ERROR],
        [accessor({ x: 1 }), ACCESSOR_ERROR],
        [accessor(wideRecord({})), ACCESSOR_ERROR],
        [Object.assign([1, 2], { extra: 3 }), SHAPE_ERROR],
        [new Array(3), SHAPE_ERROR],
        [{ x: 1, [Symbol('hidden')]: 2 }, SHAPE_ERROR],
        [Object.defineProperty({ x: 1 }, 'hidden', { value: 2 }), SHAPE_ERROR],
        [cycle, CYCLE_ERROR]
    ]) {
        const { element, errors, model } = validate(value)
        assert.equal(errors.length, 1)
        assert.match(errors[0], expected)
        assert.equal(Object.isFrozen(model), false)
        assert.equal(Object.isFrozen(element), false)
    }
})

test('containers that are shared without a cycle are no error', () => {
    const child = { list: [{ x: 1 }] }
    const { errors } = validate({ first: child, second: { third: child } })

    assert.deepEqual(errors, [])
})
