import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonExtensionBoundary } from '../src/core/context/CircuitJsonExtensionBoundary.mjs'
import { OwnKeys } from '../src/core/context/OwnKeys.mjs'
import { StructuredDataSnapshot } from '../src/core/context/StructuredDataSnapshot.mjs'

/**
 * Adopts one toolkit-created graph in a single step.
 * @param {unknown} graph Extension graph.
 * @returns {any} Adopted immutable graph.
 */
function adopt(graph) {
    return CircuitJsonExtensionBoundary.copyReadonly(graph, null, {
        standardBuiltins: true
    })
}

/**
 * Adopts one structured clone in slices.
 * @param {unknown} graph Extension graph.
 * @param {() => Promise<void> | void} [pause] Host scheduler.
 * @returns {Promise<any>} Adopted immutable graph.
 */
async function adoptInSlices(graph, pause = () => {}) {
    return CircuitJsonExtensionBoundary.copyReadonlyAsync(graph, {
        standardBuiltins: true,
        yield: pause
    })
}

/**
 * Creates neutral placement records.
 * @param {number} count Number of records.
 * @returns {{ id: string, at: { x: number, y: number } }[]} Fake records.
 */
function createRecords(count) {
    return Array.from({ length: count }, (_, index) => ({
        id: `record-${index}`,
        at: { x: index, y: index / 2 }
    }))
}

/**
 * Adopts one graph under its own item limit.
 * @param {unknown} graph Extension graph.
 * @param {number} [maxItems] Highest number of items.
 * @returns {{ bytes: number, items: number }} Accounted work.
 */
function measure(graph, maxItems = 1_000_000) {
    const state = StructuredDataSnapshot.createState({
        label: 'Fake extension',
        maxBytes: 1_000_000,
        maxItems,
        standardBuiltins: true
    })
    StructuredDataSnapshot.adoptStructuredClone(graph, state)
    return { bytes: state.bytes, items: state.items }
}

/**
 * Counts the property inspections of one operation.
 * @param {() => unknown} operation Inspected operation.
 * @returns {number} Number of descriptor reads.
 */
function countInspections(operation) {
    const original = Object.getOwnPropertyDescriptor
    let count = 0
    Object.getOwnPropertyDescriptor = (...args) => {
        count += 1
        return Reflect.apply(original, Object, args)
    }
    try {
        operation()
    } finally {
        Object.getOwnPropertyDescriptor = original
    }
    return count
}

test('uninterrupted adoption inspects every property exactly once', () => {
    // Root, namespace, list, and 100 records with a nested point each.
    const properties = 1 + 1 + 100 + 100 * 2 + 100 * 2
    const graph = { fake: { records: createRecords(100) } }

    assert.equal(
        countInspections(() => adopt(graph)),
        properties
    )
    assert.equal(Object.isFrozen(graph.fake.records[99].at), true)
})

test('a rebuilt document keeps the containers that are already adopted', () => {
    const lists = {
        kept: createRecords(2_000),
        small: createRecords(3),
        texts: createRecords(2_000)
    }
    const first = adopt({ fake: { native: lists } })
    const rebuilt = {
        fake: {
            native: {
                ...first.fake.native,
                texts: first.fake.native.texts.map((text) => ({
                    ...text,
                    id: 'resolved'
                }))
            }
        }
    }

    const inspections = countInspections(() => adopt(rebuilt))
    const { kept, small, texts } = rebuilt.fake.native

    assert.strictEqual(kept, first.fake.native.kept)
    assert.deepEqual(small, first.fake.native.small)
    assert.equal(texts[1_999].id, 'resolved')
    assert.equal(Object.isFrozen(rebuilt), true)
    assert.equal(Object.isFrozen(texts[1_999]), true)
    // Each new text costs five reads: its list item, two fields, two numbers.
    // The kept records would cost the same again.
    assert.ok(inspections < 2_000 * 5 + 100, String(inspections))
})

test('a rebuilt document keeps its protected binary values at every size', () => {
    for (const count of [1, 2_000]) {
        const first = adopt({
            fake: {
                native: {
                    file: {
                        payload: new Uint8Array([1, 2, 3]),
                        records: createRecords(count)
                    }
                }
            }
        })
        const rebuilt = adopt({
            fake: { native: { ...first.fake.native, title: 'resolved' } }
        })
        const { file, title } = rebuilt.fake.native

        file.payload[0] = 9
        assert.equal(title, 'resolved')
        assert.deepEqual([...file.payload], [1, 2, 3])
        assert.deepEqual([...first.fake.native.file.payload], [1, 2, 3])
        assert.equal(file.records.length, count)
        assert.equal(Object.isFrozen(file), true)
    }
})

test('accessors that no adoption has created stay rejected', async () => {
    const createGraph = () => ({
        fake: Object.freeze(
            Object.defineProperty({}, 'late', {
                enumerable: true,
                get: () => assert.fail('accessors must not run')
            })
        )
    })

    assert.throws(() => adopt(createGraph()), /enumerable data properties/iu)
    await assert.rejects(
        () => adoptInSlices(createGraph()),
        /enumerable data properties/iu
    )
})

test('an object stays the same in all of its places when a document is rebuilt', () => {
    for (const count of [3, 300, 2_000]) {
        const rows = createRecords(count)
        const { native } = adopt({
            fake: { native: { byNumber: { 0: rows[0] }, groups: [rows], rows } }
        }).fake
        const { fake } = adopt({
            fake: {
                native: {
                    ...native,
                    picked: [native.rows[1], { ...native.rows[2], id: 'new' }],
                    title: 'resolved'
                }
            }
        })
        const rebuilt = fake.native

        assert.strictEqual(rebuilt.rows, native.rows)
        assert.strictEqual(rebuilt.groups[0], rebuilt.rows)
        assert.strictEqual(rebuilt.byNumber[0], rebuilt.rows[0])
        assert.strictEqual(rebuilt.picked[0], rebuilt.rows[1])
        assert.strictEqual(rebuilt.picked[1].at, rebuilt.rows[2].at)
        assert.equal(rebuilt.picked[1].id, 'new')
    }
})

test('containers that lead back to each other are kept or copied together', async () => {
    const createRing = (value) => {
        const ring = { first: {}, second: {}, third: {} }
        ring.first.next = ring.second
        ring.second.next = ring.third
        ring.third.next = ring.first
        // The value comes last, when the way back is known already.
        ring.first.value = value
        return ring
    }
    const kept = adopt(createRing('text'))
    const again = adopt({ first: kept.first, ring: kept, title: 'rebuilt' })

    assert.strictEqual(again.ring, kept)
    assert.strictEqual(again.first, kept.first)

    for (const adoptAny of [adopt, adoptInSlices]) {
        const { first, second, third } = createRing(new Date(0))
        for (const member of [first, second, third]) Object.freeze(member)
        const copy = await adoptAny({ first, second, third })

        assert.notStrictEqual(copy.first, first)
        assert.strictEqual(copy.first.next, copy.second)
        assert.strictEqual(copy.second.next, copy.third)
        assert.strictEqual(copy.third.next, copy.first)
        assert.equal(copy.first.value, '1970-01-01T00:00:00.000Z')
        assert.equal(first.value.getTime(), 0)
    }
})

test('a copied container still refers to its finished parts', () => {
    const { part } = adopt({ part: createRecords(3) })
    const wrap = Object.freeze({ at: new Date(0), part })
    const adopted = adopt({ part, wrap, wraps: [wrap] })

    assert.notStrictEqual(adopted.wrap, wrap)
    assert.strictEqual(adopted.wraps[0], adopted.wrap)
    assert.strictEqual(adopted.wrap.part, part)
    assert.strictEqual(adopted.part, part)
})

test('a closed container around a copied one is copied as well', async () => {
    const createGraph = () => {
        const inner = Object.freeze({ at: new Date(0) })
        return { inner, outer: Object.freeze({ inner }) }
    }
    for (const adoptAny of [adopt, adoptInSlices]) {
        const { inner, outer } = await adoptAny(createGraph())

        assert.strictEqual(outer.inner, inner)
        assert.equal(inner.at, '1970-01-01T00:00:00.000Z')
    }
})

test('an adoption changes nothing that belongs to a closed container', async () => {
    const closings = [Object.freeze, Object.seal, Object.preventExtensions]
    for (const adoptAny of [adopt, adoptInSlices]) {
        for (const close of closings) {
            const open = { at: new Date(0), list: [1] }
            const closed = close({ open, size: 2 })
            const flat = close({ size: 2 })
            const adopted = await adoptAny({ closed, flat })

            assert.deepEqual(adopted.closed, {
                open: { at: '1970-01-01T00:00:00.000Z', list: [1] },
                size: 2
            })
            assert.equal(Object.isFrozen(adopted.closed), true)
            assert.equal(Object.isFrozen(adopted.closed.open.list), true)
            assert.equal(Object.isFrozen(adopted.flat), true)
            assert.equal(Object.isFrozen(closed), close === Object.freeze)
            assert.equal(Object.isFrozen(flat), close === Object.freeze)
            assert.equal(Object.isExtensible(open.list), true)
            assert.equal(open.at.getTime(), 0)
        }
    }
})

test('closed containers are held to the same rules as open ones', async () => {
    const hidden = () => Object.defineProperty({}, 'late', { value: 1 })
    const createCases = () => [
        [{ run: () => 1 }, /clone-safe data/iu],
        [{ mark: Symbol('mark') }, /clone-safe data/iu],
        [{ [Symbol('mark')]: 1 }, /keys must be strings/iu],
        [[1, , 3], /dense and plain/iu], // eslint-disable-line no-sparse-arrays
        [Object.assign([1], { extra: 2 }), /dense and plain/iu],
        [hidden(), /enumerable data properties/iu],
        [new URL('fake:value'), /plain data objects/iu]
    ]
    for (const adoptAny of [adopt, adoptInSlices]) {
        for (const close of [(value) => value, Object.freeze]) {
            for (const [value, expected] of createCases()) {
                await assert.rejects(
                    async () => adoptAny({ list: close([close(value)]) }),
                    expected
                )
            }
        }
    }
})

test('built-in values below closed containers are normalized', async () => {
    const createGraph = () => ({
        closed: Object.freeze({
            at: Object.freeze(new Date(0)),
            lookup: Object.freeze(new Map([['a', 1]])),
            names: Object.freeze(new Set(['b'])),
            payload: new Uint8Array([1, 2])
        })
    })
    for (const adoptAny of [adopt, adoptInSlices]) {
        const { closed } = await adoptAny(createGraph())

        assert.equal(closed.at, '1970-01-01T00:00:00.000Z')
        assert.deepEqual(closed.lookup, [['a', 1]])
        assert.deepEqual(closed.names, ['b'])
        closed.payload[0] = 9
        assert.deepEqual([...closed.payload], [1, 2])
    }
})

test('a closed chain is inspected once, however long it is', () => {
    const chain = Array.from({ length: 200 }).reduce(
        (inner) => Object.freeze([inner]),
        Object.freeze({ at: new Date(0) })
    )
    // One look for the decision, one for the copy, and the entry itself.
    assert.ok(countInspections(() => adopt({ chain })) <= 2 * 201 + 1)
})

test('kept containers still count against the extension limits', () => {
    for (const count of [3, 1_000]) {
        const createFile = () => ({
            payload: new Uint8Array(100),
            records: createRecords(count)
        })
        const fresh = measure({ file: createFile() })
        const owned = [
            adopt({ file: createFile() }),
            CircuitJsonExtensionBoundary.copyReadonly({ file: createFile() })
        ]

        // The files are adopted now, so these graphs only refer to them.
        for (const { file } of owned) {
            assert.deepEqual(measure({ file }, fresh.items), fresh)
            assert.throws(
                () => measure({ file }, fresh.items - 1),
                /fake extension is too large/iu
            )
        }
    }
})

test('only a complete count rejects a document that shares its containers', () => {
    const createGraph = () => {
        const records = createRecords(1_000)
        return { selected: [...records], records }
    }
    const { items } = measure(createGraph())
    const { records, selected } = adopt(createGraph())
    // The size that is remembered for one of the lists includes the records,
    // which this graph also reaches through its own selection.
    const graph = { picked: records.slice(0, 500), records, selected }
    const exact = items + 1 + 1 + 500

    assert.deepEqual(measure({ ...graph }, exact).items, exact)
    assert.throws(
        () => measure({ ...graph }, exact - 1),
        /fake extension is too large/iu
    )
})

test('kept containers still obey the supported nesting', () => {
    const nest = (levels, value) =>
        Array.from({ length: levels }).reduce((inner) => [inner], value)
    // The points of the records are 202 levels below the list.
    const { list } = adopt({ list: nest(200, createRecords(1_000)) })

    assert.strictEqual(adopt({ list }).list, list)
    assert.equal(Object.isFrozen(adopt(nest(50, list))), true)
    assert.throws(() => adopt(nest(60, list)), /nested too deeply/iu)
    assert.strictEqual(adopt({ list }).list, list)
})

test('containers that are closed already are adopted as normalized copies', async () => {
    const createGraph = () => ({
        fake: Object.freeze({
            createdAt: new Date('2026-01-02T03:04:05.000Z'),
            lookup: new Map([['a', Object.freeze([1, 2])]]),
            open: { points: [{ x: 1 }] },
            payload: new Uint8Array([1, 2, 3])
        })
    })
    for (const adopted of [
        adopt(createGraph()),
        await adoptInSlices(createGraph())
    ]) {
        const { createdAt, lookup, open, payload } = adopted.fake
        assert.equal(createdAt, '2026-01-02T03:04:05.000Z')
        assert.deepEqual(lookup, [['a', [1, 2]]])
        assert.deepEqual(open, { points: [{ x: 1 }] })
        assert.deepEqual([...payload], [1, 2, 3])
        assert.notStrictEqual(adopted.fake.payload, payload)
        for (const value of [adopted, adopted.fake, lookup, lookup[0], open]) {
            assert.equal(Object.isFrozen(value), true)
        }
    }
})

test('copies of closed containers keep names that every object inherits', () => {
    const source = Object.freeze(
        JSON.parse('{ "__proto__": { "a": 1 }, "toString": "text" }')
    )
    const { record } = adopt({ record: source })

    assert.notStrictEqual(record, source)
    assert.deepEqual(Reflect.ownKeys(record), ['__proto__', 'toString'])
    assert.equal(Object.getPrototypeOf(record), Object.prototype)
    assert.equal(record.toString, 'text')
})

test('binary values inside collections are only readable as copies', async () => {
    const createGraph = () => ({
        fake: {
            layers: new Map([['top', new Uint8Array([4, 5])]]),
            masks: new Set([new Uint8Array([6, 7]).buffer])
        }
    })
    for (const adopted of [
        adopt(createGraph()),
        await adoptInSlices(structuredClone(createGraph()))
    ]) {
        const { layers, masks } = adopted.fake
        layers[0][1][0] = 9
        assert.deepEqual([...layers[0][1]], [4, 5])
        assert.deepEqual([...new Uint8Array(masks[0])], [6, 7])
        assert.equal(Object.isFrozen(layers[0]), true)
        assert.equal(Object.isFrozen(masks), true)
    }
})

test('a rejected uninterrupted adoption leaves the graph as it was', () => {
    const graph = {
        fake: {
            createdAt: new Date(0),
            payload: new Uint8Array([1]),
            records: createRecords(3),
            // The unsupported value comes last, after everything else is read.
            unsupported: () => 1
        }
    }
    const { createdAt, payload } = graph.fake

    assert.throws(() => adopt(graph), /clone-safe data/iu)
    assert.strictEqual(graph.fake.createdAt, createdAt)
    assert.strictEqual(graph.fake.payload, payload)
    assert.equal(Object.isFrozen(graph.fake.records[0]), false)
    assert.equal(Object.isExtensible(graph), true)
})

test('completed records are locked one pause later instead of at the end', async () => {
    const graph = structuredClone({ fake: { records: createRecords(20_000) } })
    const [first] = graph.fake.records
    const states = []

    await adoptInSlices(graph, () => {
        states.push(Object.isFrozen(first))
    })

    // The record is complete in the first slice, compared after the first
    // pause, and frozen long before the adoption of the last record ends.
    assert.deepEqual(states.slice(0, 2), [false, true])
    // No slice covers more than 2,048 of the 100,000 properties.
    assert.ok(states.length >= 100_000 / 2_048, String(states.length))
    assert.equal(Object.isFrozen(graph.fake.records), true)
})

test('own keys include hidden and symbol keys in their original order', () => {
    const marker = Symbol('marker')
    const record = { b: 1, a: 2, 7: 3 }
    Object.defineProperty(record, 'hidden', { value: 4 })
    record[marker] = 5
    const array = Object.assign([1, 2], { extra: 3 })

    for (const value of [record, array, [], {}, Object.create(null)]) {
        assert.deepEqual(OwnKeys.of(value), Reflect.ownKeys(value))
    }
})
