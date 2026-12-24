import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonDocumentContext } from '../src/core/context/CircuitJsonDocumentContext.mjs'
import { StructuredDataSnapshot } from '../src/core/context/StructuredDataSnapshot.mjs'
import { DocumentResult } from '../src/core/contracts/DocumentResult.mjs'
import { AdoptedGraph } from './helpers/AdoptedGraph.mjs'

const COMPONENT = {
    type: 'source_component',
    ftype: 'simple_chip',
    source_component_id: 'source_component_0',
    name: 'A1'
}

/**
 * Creates more records than one slice of an adoption covers.
 * @param {number} [count] Number of records.
 * @returns {{ index: number, point: { x: number } }[]} Fake records.
 */
function createRecords(count = 3_000) {
    return Array.from({ length: count }, (_, index) => ({
        index,
        point: { x: index / 2 }
    }))
}

/**
 * Creates the fields of one fake document with source data.
 * @param {Record<string, unknown>} native Fake source data.
 * @param {object[]} [model] CircuitJSON rows.
 * @returns {Record<string, any>} Document fields.
 */
function createFields(native, model = []) {
    return {
        model,
        source: { format: 'fake', fileName: 'fake.board', fileType: 'pcb' },
        extensions: { fake: { $meta: { included: ['fake.native'] }, native } }
    }
}

/**
 * Creates one document that its sender leaves open for the receiver.
 * @param {Record<string, unknown>} native Fake source data.
 * @param {object[]} [model] CircuitJSON rows.
 * @returns {Record<string, any>} Document result.
 */
function createTransferred(native, model) {
    return DocumentResult.createValidatedOwned(createFields(native, model), {
        isTransferred: true
    })
}

/**
 * Prepares one document of a message.
 * @param {Record<string, any>} document Received document.
 * @param {() => void} [pause] Host scheduler.
 * @returns {Promise<unknown>} Prepared context.
 */
function prepareReceived(document, pause = () => {}) {
    return CircuitJsonDocumentContext.prepareStructuredCloneAsync(document, {
        ownership: 'received',
        yield: pause
    })
}

/**
 * Sends one document through a message and prepares the received copy.
 * @param {Record<string, any>} document Document result of a sender.
 * @param {'exclusive' | 'received'} ownership Stated ownership.
 * @returns {Promise<{ document: Record<string, any>, pauses: number }>} Received document and number of pauses.
 */
async function receive(document, ownership) {
    const copy = structuredClone(document)
    let pauses = 0
    await CircuitJsonDocumentContext.prepareStructuredCloneAsync(copy, {
        ownership,
        yield: () => {
            pauses += 1
        }
    })
    return { document: copy, pauses }
}

const PLAIN_GRAPHS = {
    scalars: () => ({
        values: [0, -0, 1.5, NaN, 1n, '', 'text', true, null, undefined]
    }),
    'long texts': () => ({ text: 'ä€😀'.repeat(50_000) }),
    'inherited names': () =>
        JSON.parse('{ "__proto__": { "a": 1 }, "toString": 2, "7": 3 }'),
    'empty containers': () => ({ list: [], record: {}, lists: [[], [[]]] }),
    'shared containers': () => {
        const shared = { records: createRecords() }
        return { first: shared, second: shared, records: shared.records }
    },
    'shared binary values': () => {
        const bytes = new Uint8Array([1, 2, 3])
        const records = createRecords()
        records[0].bytes = bytes
        records[2_999].bytes = bytes
        return { bytes, records, list: [bytes, bytes, bytes.buffer] }
    },
    'parts of a buffer': () => {
        const { buffer } = new Uint8Array([1, 2, 3, 4])
        return {
            view: new DataView(buffer, 1, 2),
            part: new Uint8Array(buffer, 2)
        }
    }
}

const OTHER_GRAPHS = {
    rings: () => {
        const ring = { records: createRecords(), next: null }
        ring.next = { back: ring }
        return ring
    },
    collections: () => ({
        records: createRecords(),
        layers: new Map([['top', createRecords()]]),
        names: new Set(['a', 'b'])
    }),
    dates: () => ({ records: createRecords(), createdAt: new Date(0) }),
    patterns: () => ({ pattern: /a+/giu, records: createRecords() }),
    'binary values beside collections': () => {
        const bytes = new Uint8Array([1, 2, 3])
        return {
            bytes,
            list: [bytes, { bytes }],
            layers: new Map([['top', { bytes }]]),
            again: { bytes }
        }
    }
}

test('a received graph of plain data is sealed in place', async () => {
    for (const [name, createGraph] of Object.entries(PLAIN_GRAPHS)) {
        const received = structuredClone(createGraph())
        const adopted = await StructuredDataSnapshot.adoptStructuredCloneAsync(
            structuredClone(createGraph()),
            StructuredDataSnapshot.createState({
                label: 'Fake extension',
                maxBytes: 10_000_000,
                maxItems: 1_000_000,
                preserveBinary: true,
                standardBuiltins: true
            }),
            () => {}
        )
        assert.equal(
            await StructuredDataSnapshot.sealReceivedAsync(received, () => {}),
            true,
            name
        )
        assert.deepEqual(
            AdoptedGraph.describe(received),
            AdoptedGraph.describe(adopted),
            name
        )
    }
})

test('a received graph with rings or other values needs a complete adoption', async () => {
    for (const [name, createGraph] of Object.entries(OTHER_GRAPHS)) {
        assert.equal(
            await StructuredDataSnapshot.sealReceivedAsync(
                structuredClone(createGraph()),
                () => {}
            ),
            false,
            name
        )
    }
})

test('received and exclusive documents have the same content', async () => {
    const graphs = { ...PLAIN_GRAPHS, ...OTHER_GRAPHS }
    for (const [name, createGraph] of Object.entries(graphs)) {
        const document = DocumentResult.createValidatedOwned(
            createFields(createGraph())
        )
        const exclusive = await receive(document, 'exclusive')
        const received = await receive(document, 'received')
        assert.deepEqual(
            AdoptedGraph.describe(received.document),
            AdoptedGraph.describe(exclusive.document),
            name
        )
        assert.equal(Object.isFrozen(received.document.extensions), true, name)
    }
})

/**
 * Creates fake rows with points, which are containers of their own.
 * @param {number} count Number of rows.
 * @returns {object[]} CircuitJSON rows.
 */
function createPaths(count) {
    return Array.from({ length: count }, (_, index) => ({
        type: 'pcb_silkscreen_path',
        pcb_silkscreen_path_id: `path_${index}`,
        pcb_component_id: 'pcb_component_0',
        layer: 'top',
        route: [
            { x: index, y: 0 },
            { x: index, y: 1.5 }
        ],
        stroke_width: 0.1
    }))
}

/**
 * Prepares a received copy whose model was changed on the way.
 * @param {(copy: Record<string, any>) => void} change Changes the copy.
 * @param {(copy: Record<string, any>) => void} [duringPause] Changes it while it is prepared.
 * @returns {Promise<unknown>} Prepared context.
 */
function receiveChanged(change, duringPause = () => {}) {
    const copy = structuredClone(
        createTransferred({}, [{ ...COMPONENT }, ...createPaths(3_000)])
    )
    change(copy)
    return prepareReceived(copy, () => duringPause(copy))
}

test('a received model is sealed without a second validation', async () => {
    const document = createTransferred({}, [
        { ...COMPONENT },
        ...createPaths(3_000)
    ])
    const prepared = {}
    for (const ownership of ['exclusive', 'received']) {
        const copy = structuredClone(document)
        const { model } = copy
        let pauses = 0
        const context =
            await CircuitJsonDocumentContext.prepareStructuredCloneAsync(copy, {
                indexes: ['elements'],
                ownership,
                yield: () => {
                    pauses += 1
                }
            })
        assert.equal(copy.model, model, ownership)
        assert.equal(Object.isFrozen(model[3_000].route[1]), true, ownership)
        prepared[ownership] = {
            pauses,
            passes: context.statistics.validationPasses,
            graph: AdoptedGraph.describe(copy)
        }
    }

    assert.deepEqual(prepared.received.graph, prepared.exclusive.graph)
    assert.equal(prepared.exclusive.passes, 1)
    assert.equal(prepared.received.passes, 0)
    // 3,000 rows with 9,000 containers in them have 39,000 properties.
    assert.ok(
        prepared.received.pauses - prepared.exclusive.pauses >= 39_000 / 2_048
    )
})

test('a received model that no sender can have validated is checked', async () => {
    for (const value of [new Date(0), new Uint8Array(2), new Map()]) {
        await assert.rejects(
            receiveChanged((copy) => {
                copy.model[2_000].route[1] = value
            }),
            /only primitives, plain objects and arrays/u
        )
    }
    await assert.rejects(
        receiveChanged((copy) => {
            copy.model.push({ type: 'source_component' })
            copy.model.length += 1
        }),
        /must use dense arrays/u
    )
})

test('a received model must stay in place while it is sealed', async () => {
    await assert.rejects(
        receiveChanged(
            () => {},
            (copy) => {
                copy.model = [...copy.model]
            }
        ),
        /model changed during its adoption/u
    )
})

test('received arrays with holes or further properties are rejected', async () => {
    const lists = [new Array(2), Object.assign([1, 2], { extra: { x: 1 } })]
    for (const list of lists) {
        const document = createTransferred({ records: createRecords(), list })
        for (const ownership of ['exclusive', 'received']) {
            await assert.rejects(
                receive(document, ownership),
                /must be dense and plain/u
            )
        }
    }
})

test('documents of one message can share source data', async () => {
    const createDocuments = (saved) => {
        const shared = { records: createRecords(), saved: { at: saved } }
        return structuredClone(
            ['a', 'b'].map((name) => createTransferred({ name, shared }))
        )
    }
    const describePrepared = async (document) => {
        await prepareReceived(document)
        return AdoptedGraph.describe(document)
    }
    // Only a complete adoption knows dates, so one pass stops in the middle.
    for (const saved of ['1970', new Date(0)]) {
        const expected = []
        const prepared = []
        for (const document of createDocuments(saved)) {
            const { document: alone } = await receive(document, 'exclusive')
            expected.push(AdoptedGraph.describe(alone))
        }
        for (const document of createDocuments(saved)) {
            prepared.push(await describePrepared(document))
        }
        assert.deepEqual(prepared, expected)
        if (saved instanceof Date) continue
        assert.deepEqual(
            await Promise.all(createDocuments(saved).map(describePrepared)),
            expected
        )
    }
})

test('a received document can be prepared again after a failure', async () => {
    const document = createTransferred({ records: createRecords() })
    const received = structuredClone(document)
    let pauses = 0
    await assert.rejects(
        prepareReceived(received, () => {
            pauses += 1
            if (pauses === 3) throw new Error('stopped')
        }),
        /stopped/u
    )
    await prepareReceived(received)
    assert.deepEqual(
        AdoptedGraph.describe(received),
        AdoptedGraph.describe((await receive(document, 'exclusive')).document)
    )
})

test('received values in shared memory are copied', async () => {
    const memory = new Uint8Array(new SharedArrayBuffer(3))
    memory.set([1, 2, 3])
    const { document } = await receive(
        createTransferred({ bytes: memory }),
        'received'
    )
    memory[0] = 9
    assert.deepEqual([...document.extensions.fake.native.bytes], [1, 2, 3])
})

test('received binary values are read as copies', async () => {
    const { document } = await receive(
        DocumentResult.createValidatedOwned(
            createFields({ bytes: new Uint8Array([1, 2, 3]) })
        ),
        'received'
    )
    const { native } = document.extensions.fake
    native.bytes[0] = 9
    assert.deepEqual([...native.bytes], [1, 2, 3])
    assert.throws(() => {
        native.bytes = new Uint8Array([4])
    }, TypeError)
})

test('a received document is prepared in bounded slices', async () => {
    const small = await receive(
        DocumentResult.createValidatedOwned(createFields({ list: [1, 2] })),
        'received'
    )
    const large = await receive(
        DocumentResult.createValidatedOwned(
            createFields({ records: createRecords(20_000) })
        ),
        'received'
    )
    // 20,000 records and points have 60,000 properties.
    assert.ok(large.pauses - small.pauses >= 60_000 / 2_048)
})

test('only known kinds of ownership prepare a document', async () => {
    const document = DocumentResult.createValidatedOwned(createFields({}))
    for (const ownership of [undefined, '', 'shared', true]) {
        await assert.rejects(
            CircuitJsonDocumentContext.prepareStructuredCloneAsync(
                structuredClone(document),
                { ownership }
            ),
            /requires exclusive ownership/u
        )
    }
})

test('a transferred document is the same for its receiver', async () => {
    for (const [name, createGraph] of Object.entries({
        ...PLAIN_GRAPHS,
        ...OTHER_GRAPHS
    })) {
        const sealed = DocumentResult.createValidatedOwned(
            createFields(createGraph(), [{ ...COMPONENT }])
        )
        const transferred = DocumentResult.createValidatedOwned(
            createFields(createGraph(), [{ ...COMPONENT }]),
            { isTransferred: true }
        )
        assert.deepEqual(
            AdoptedGraph.describe(
                (await receive(transferred, 'received')).document
            ),
            AdoptedGraph.describe(
                (await receive(sealed, 'exclusive')).document
            ),
            name
        )
    }
})

test('a transferred document leaves only its source data open', () => {
    const records = createRecords(2)
    const document = DocumentResult.createValidatedOwned(
        createFields({ records }, [{ ...COMPONENT }]),
        { isTransferred: true }
    )
    assert.equal(Object.isFrozen(document.model[0]), true)
    assert.equal(Object.isFrozen(document.extensions), true)
    assert.equal(document.extensions.fake.native.records, records)
    assert.equal(Object.isFrozen(records), false)
    assert.throws(
        () =>
            DocumentResult.createValidatedOwned(
                createFields({}, [{ type: 'source_component' }]),
                { isTransferred: true }
            ),
        /does not match the pinned upstream schema/u
    )
})

test('data of a caller is sealed for every document', () => {
    const document = DocumentResult.createValidated(
        createFields({ records: createRecords(2) }),
        { isTransferred: true }
    )
    const { records } = document.extensions.fake.native
    assert.equal(Object.isFrozen(records), true)
    assert.equal(Object.isFrozen(records[1].point), true)
})
