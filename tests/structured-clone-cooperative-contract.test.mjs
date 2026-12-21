import assert from 'node:assert/strict'
import test from 'node:test'
import { StructuredDataSnapshot } from '../src/core/context/StructuredDataSnapshot.mjs'

const LIMITS = {
    label: 'Fake extension',
    maxBytes: 1_000_000,
    maxItems: 1_000_000,
    preserveBinary: true,
    standardBuiltins: true
}

/**
 * Creates more records than one slice of the cooperative adoption covers.
 * @param {number} [count] Number of records.
 * @returns {{ index: number }[]} Fake records.
 */
function createRecords(count = 3_000) {
    return Array.from({ length: count }, (_, index) => ({ index }))
}

/**
 * Describes one adopted graph with everything that a caller can observe:
 * content, order, locks, and the places that hold the same container.
 * @param {unknown} root Adopted graph.
 * @returns {unknown[]} Comparable description.
 */
function describe(root) {
    const places = new Map()
    const rows = []
    const visit = (value) => {
        if (typeof value !== 'object' || value === null) return value
        if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
            // Protected values are read as copies, so a change stays outside.
            const bytes = new Uint8Array(value.buffer || value)
            return `${value.constructor.name} ${bytes.join(' ')}`
        }
        if (places.has(value)) return `place ${places.get(value)}`
        const place = places.size
        places.set(value, place)
        const row = [place, Array.isArray(value), Object.isFrozen(value)]
        rows.push(row)
        for (const key of Reflect.ownKeys(value)) {
            const { get } = Object.getOwnPropertyDescriptor(value, key)
            if (key === 'length' && Array.isArray(value)) continue
            row.push([key, typeof get, visit(value[key])])
        }
        return `place ${place}`
    }
    return [visit(root), rows]
}

/**
 * Runs one adoption and returns its result, accounting, or failure.
 * @param {() => unknown} createGraph Creates a fresh graph.
 * @param {boolean} slices Whether the adoption gives up control.
 * @param {Record<string, any>} [limits] Limits that differ from the default.
 * @returns {Promise<unknown[]>} Comparable outcome.
 */
async function outcome(createGraph, slices, limits = {}) {
    const state = StructuredDataSnapshot.createState({ ...LIMITS, ...limits })
    try {
        const adopted = slices
            ? await StructuredDataSnapshot.adoptStructuredCloneAsync(
                  createGraph(),
                  state,
                  () => {}
              )
            : StructuredDataSnapshot.adoptStructuredClone(createGraph(), state)
        return [state.items, state.bytes, ...describe(adopted)]
    } catch (error) {
        return [error.name, error.message]
    }
}

test('both ways of adoption agree on the result of every graph', async () => {
    const graphs = {
        scalars: () => [0, -0, 1.5, NaN, 1n, '', 'text', true, null, undefined],
        'long texts': () => ({ text: 'ä€😀'.repeat(50_000) }),
        'inherited names': () =>
            JSON.parse('{ "__proto__": { "a": 1 }, "toString": 2, "7": 3 }'),
        'no prototype': () =>
            Object.assign(Object.create(null), { records: createRecords(2) }),
        'shared containers': () => {
            const shared = { records: createRecords() }
            return { first: shared, second: shared, records: shared.records }
        },
        rings: () => {
            const ring = { records: createRecords(), next: null }
            ring.next = { back: ring }
            return ring
        },
        'closed containers': () => {
            const closed = Object.freeze({ records: createRecords() })
            return { closed, again: closed, open: { closed } }
        },
        'shared binary values': () => {
            const bytes = new Uint8Array([1, 2, 3])
            const records = createRecords()
            records[0].bytes = bytes
            records[2_999].bytes = bytes
            return { bytes, records, list: [bytes, bytes, bytes.buffer] }
        },
        collections: () => ({
            layers: new Map([['top', createRecords()]]),
            names: new Set(['a', new Uint8Array([4])]),
            createdAt: new Date(0),
            pattern: /a+/giu
        }),
        functions: () => ({ records: createRecords(), last: () => 1 }),
        symbols: () => ({ records: createRecords(), last: Symbol('a') }),
        holes: () => ({ records: createRecords(), last: new Array(2) }),
        accessors: () => ({
            records: createRecords(),
            get last() {
                return 1
            }
        }),
        'foreign classes': () => ({ last: new (class Fake {})() })
    }
    for (const [name, createGraph] of Object.entries(graphs)) {
        assert.deepEqual(
            await outcome(createGraph, true),
            await outcome(createGraph, false),
            name
        )
    }
})

test('both ways of adoption hold the same limits', async () => {
    const nested = (depth) => {
        let graph = {}
        for (let level = 0; level < depth; level += 1) graph = { graph }
        return graph
    }
    const cases = [
        // One array, its records, and one property for each of them.
        [() => createRecords(), { maxItems: 9_001 }, { maxItems: 9_000 }],
        [
            () => ({ text: 'ä'.repeat(50_000) }),
            { maxBytes: 100_000 },
            { maxBytes: 99_999 }
        ],
        [
            () => [new Uint8Array(5_000)],
            { maxBytes: 5_000 },
            { maxBytes: 4_999 }
        ]
    ]
    for (const [createGraph, enough, tooFew] of cases) {
        for (const slices of [false, true]) {
            const accepted = await outcome(createGraph, slices, enough)
            const rejected = await outcome(createGraph, slices, tooFew)
            assert.equal(typeof accepted[0], 'number', accepted[1])
            assert.equal(rejected[0], 'TypeError')
            assert.match(rejected[1], /^Fake extension /u)
        }
    }
    for (const depth of [200, 255, 256, 257, 300]) {
        assert.deepEqual(
            await outcome(() => nested(depth), true),
            await outcome(() => nested(depth), false),
            `nesting ${depth}`
        )
    }
    assert.equal(typeof (await outcome(() => nested(200), true))[0], 'number')
    assert.equal((await outcome(() => nested(300), true))[0], 'TypeError')
})

test('one slice covers a bounded number of records', async () => {
    const records = createRecords(12_000)
    const acquired = []

    await StructuredDataSnapshot.adoptStructuredCloneAsync(
        { records },
        StructuredDataSnapshot.createState(LIMITS),
        () => {
            const open = records.findIndex((row) => Object.isExtensible(row))
            acquired.push(open < 0 ? records.length : open)
        }
    )

    // Every record takes two of the 2,048 steps of a slice.
    for (const [index, count] of acquired.entries()) {
        assert.ok(count - (acquired[index - 1] || 0) <= 1_024, String(acquired))
    }
    assert.ok(acquired.length >= 20, String(acquired.length))
})

test('an acquired record has to stay as it is until it is locked', async () => {
    const change = (descriptor) => (record) =>
        Object.defineProperty(record, 'index', descriptor)
    const changes = {
        'another value': (record) => (record.index = -1),
        'removed property': (record) => delete record.index,
        'read-only property': change({ writable: false }),
        'hidden property': change({ enumerable: false }),
        'fixed property': change({ configurable: false }),
        accessor: change({ get: () => 0 })
    }
    for (const [name, apply] of Object.entries(changes)) {
        const records = createRecords()
        let pauses = 0
        await assert.rejects(
            StructuredDataSnapshot.adoptStructuredCloneAsync(
                { records },
                StructuredDataSnapshot.createState(LIMITS),
                () => {
                    pauses += 1
                    if (pauses === 1) apply(records[0])
                }
            ),
            /changed during adoption/iu,
            name
        )
    }
})

test('an acquired record takes neither new properties nor another prototype', async () => {
    const records = createRecords()
    const changes = [
        () => Object.defineProperty(records[0], 'added', { value: 1 }),
        () => Object.setPrototypeOf(records[0], null)
    ]
    let pauses = 0

    await StructuredDataSnapshot.adoptStructuredCloneAsync(
        { records },
        StructuredDataSnapshot.createState(LIMITS),
        () => {
            pauses += 1
            // The record is complete, but waits to be compared and locked.
            if (pauses > 1) return
            assert.equal(Object.isFrozen(records[0]), false)
            for (const change of changes) assert.throws(change, TypeError)
        }
    )

    assert.ok(pauses > 1)
    assert.deepEqual(Reflect.ownKeys(records[0]), ['index'])
    assert.equal(Object.getPrototypeOf(records[0]), Object.prototype)
})
