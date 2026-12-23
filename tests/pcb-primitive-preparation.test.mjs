import assert from 'node:assert/strict'
import test from 'node:test'
import {
    CircuitJsonDocumentContext,
    Parser,
    PcbInteractionIndex
} from '../src/index.mjs'
import {
    CircuitJsonPcbPrimitiveBuilder,
    CircuitJsonPcbPrimitiveIndex,
    CircuitJsonPcbSvgRenderer,
    PcbInteractionPrimitiveModel
} from '../src/extensions.mjs'
import { DocumentResult } from '../src/core/contracts/DocumentResult.mjs'
import { createRichCircuitJsonDocument } from './helpers/FakePcbInteractionDocuments.mjs'

const BOARD = {
    type: 'pcb_board',
    pcb_board_id: 'board',
    center: { x: 15, y: 10 },
    width: 30,
    height: 20,
    thickness: 1.6,
    num_layers: 2,
    material: 'fr4'
}

/**
 * Builds an invented board whose source traces name several ports and nets,
 * among them a port that the board does not have.
 * @returns {object[]}
 */
function connectedBoard() {
    const ports = ['1', '2'].map((name, index) => ({
        type: 'source_port',
        source_port_id: `port_${name}`,
        source_component_id: 'part',
        name,
        x: 5 + 4 * index
    }))
    return [
        structuredClone(BOARD),
        {
            type: 'source_component',
            source_component_id: 'part',
            name: 'U1',
            ftype: 'simple_chip'
        },
        ...ports.map(({ x, ...port }) => port),
        {
            type: 'source_net',
            source_net_id: 'net_a',
            name: 'A',
            member_source_group_ids: []
        },
        {
            type: 'source_trace',
            source_trace_id: 'link_a',
            display_name: 'A',
            max_length: 2,
            connected_source_port_ids: ['port_1', 'port_2', 'port_gone'],
            connected_source_net_ids: ['net_a']
        },
        {
            type: 'pcb_component',
            pcb_component_id: 'placed',
            source_component_id: 'part',
            center: { x: 7, y: 5 },
            width: 6,
            height: 2,
            layer: 'top',
            rotation: 0
        },
        ...ports.flatMap(({ x, name }) => [
            {
                type: 'pcb_port',
                pcb_port_id: `place_${name}`,
                source_port_id: `port_${name}`,
                pcb_component_id: 'placed',
                x,
                y: 5,
                layers: ['top'],
                net: 'A'
            },
            {
                type: 'pcb_smtpad',
                pcb_smtpad_id: `pad_${name}`,
                pcb_port_id: `place_${name}`,
                pcb_component_id: 'placed',
                shape: 'rect',
                x,
                y: 5,
                width: 1,
                height: 1,
                layer: 'top'
            }
        ]),
        {
            type: 'pcb_trace',
            pcb_trace_id: 'copper_a',
            source_trace_id: 'link_a',
            route: ports.map(({ x }) => ({
                route_type: 'wire',
                x,
                y: 5,
                width: 0.2,
                layer: 'top'
            }))
        }
    ]
}

/**
 * Builds an invented board of an earlier version: the outline of its drilled
 * pad counts from the board instead of the pad.
 * @returns {object[]}
 */
function earlierBoard() {
    return [
        {
            type: 'source_project_metadata',
            name: 'invented',
            software_used_string: 'KiCad'
        },
        structuredClone(BOARD),
        {
            type: 'pcb_plated_hole',
            pcb_plated_hole_id: 'pad',
            shape: 'hole_with_polygon_pad',
            hole_shape: 'circle',
            hole_diameter: 0.8,
            x: 20,
            y: 6,
            layers: ['top', 'bottom'],
            pad_outline: [
                { x: 19, y: 5 },
                { x: 23, y: 5 },
                { x: 19, y: 8 }
            ]
        }
    ]
}

const BOARDS = [
    ['many kinds of rows', createRichCircuitJsonDocument],
    ['connected traces', connectedBoard],
    ['an outline of an earlier version', earlierBoard]
]
const REPORTS = {
    virtualLayers: [],
    diagnostics: [],
    airwires: [],
    traceLengths: []
}

/**
 * Prepares a board in the ways that lead to a context. Documents of other
 * toolkits are checked before, and their rows stay as they are.
 * @param {() => object[]} rows Builds the rows.
 * @returns {Record<string, CircuitJsonDocumentContext>}
 */
function contexts(rows) {
    return {
        'context of rows': CircuitJsonDocumentContext.prepare(rows()),
        'context of a checked document': CircuitJsonDocumentContext.prepare(
            DocumentResult.createValidated({
                fileName: 'board.json',
                model: [...rows()]
            })
        )
    }
}

/**
 * Collects every object that a model leads to.
 * @param {object} root Model.
 * @returns {Set<object>}
 */
function reachable(root) {
    const found = new Set([root])
    // A set also visits what is added on the way.
    for (const item of found) {
        for (const key of Reflect.ownKeys(item)) {
            if (item[key] && typeof item[key] === 'object') {
                found.add(item[key])
            }
        }
    }
    return found
}

test('buildGeometry is the model of build without its reports', () => {
    const reported = new Set()
    for (const [name, rows] of BOARDS) {
        const forms = {
            rows: rows(),
            'wrapped rows': { elements: rows() },
            document: Parser.parse({
                fileName: 'board.json',
                data: JSON.stringify([...rows()])
            }),
            ...contexts(rows)
        }
        for (const [form, model] of Object.entries(forms)) {
            const complete = PcbInteractionPrimitiveModel.build(model)
            const geometry = PcbInteractionPrimitiveModel.buildGeometry(model)
            const message = `${form} with ${name}`
            assert.ok(geometry.primitives.length > 1, message)
            assert.deepEqual(geometry, { ...complete, ...REPORTS }, message)
            for (const report of Object.keys(REPORTS)) {
                if (complete[report].length) reported.add(report)
            }
        }
    }
    // Empty reports everywhere would make the comparison worthless.
    assert.deepEqual([...reported].sort(), Object.keys(REPORTS).sort())
})

test('buildGeometry answers unusable input with an empty model', () => {
    for (const input of [null, undefined, 7, 'board', {}, [], [{}], [null]]) {
        assert.deepEqual(
            PcbInteractionPrimitiveModel.buildGeometry(input),
            PcbInteractionPrimitiveModel.build(input)
        )
    }
})

test('a prepared index leads to the same model as bare rows', () => {
    for (const [name, rows] of BOARDS) {
        for (const [form, context] of Object.entries(contexts(rows))) {
            for (const method of ['build', 'buildGeometry']) {
                assert.deepEqual(
                    PcbInteractionPrimitiveModel[method](context),
                    PcbInteractionPrimitiveModel[method](rows()),
                    `${method}, ${form} with ${name}`
                )
            }
        }
    }
})

test('the index of a context states what the index of its rows states', () => {
    const geometry = [
        'elementsByType',
        'sourceComponentById',
        'pcbComponentById'
    ]
    const reports = ['sourceTraceConnectivity', 'diagnostics']
    for (const [name, rows] of BOARDS) {
        const index = CircuitJsonPcbPrimitiveIndex.build([...rows()])
        for (const [form, context] of Object.entries(contexts(rows))) {
            for (const [connectivity, fields] of [
                [false, geometry],
                [true, [...geometry, ...reports]]
            ]) {
                const prepared = CircuitJsonPcbPrimitiveIndex.ofContext(
                    context,
                    { connectivity }
                )
                for (const field of fields) {
                    const message = `${field}, ${form} with ${name}`
                    assert.ok(index[field], message)
                    assert.deepEqual(prepared[field], index[field], message)
                }
            }
        }
    }
})

test('models of a context share its indexes', () => {
    const context = CircuitJsonDocumentContext.prepare(connectedBoard())
    const geometry = PcbInteractionPrimitiveModel.buildGeometry(context)
    PcbInteractionIndex.create(context)
    // Connections and diagnostics serve the reports only.
    assert.deepEqual(context.statistics.indexBuilds, { elements: 1 })

    const complete = PcbInteractionPrimitiveModel.build(context)
    CircuitJsonPcbSvgRenderer.render(context)
    assert.equal(PcbInteractionPrimitiveModel.build(context), complete)
    assert.equal(PcbInteractionPrimitiveModel.buildGeometry(context), geometry)
    assert.equal(complete.primitives, geometry.primitives)
    assert.deepEqual(context.statistics.indexBuilds, {
        elements: 1,
        connectivity: 1
    })
})

test('models of a context are read-only in every part', () => {
    for (const [name, rows] of BOARDS) {
        for (const [form, context] of Object.entries(contexts(rows))) {
            for (const method of ['buildGeometry', 'build']) {
                const parts = reachable(
                    PcbInteractionPrimitiveModel[method](context)
                )
                assert.ok(parts.size > 20, name)
                assert.deepEqual(
                    [...parts].filter((part) => !Object.isFrozen(part)),
                    [],
                    `${method}, ${form} with ${name}`
                )
            }
        }
    }
})

test('a model that leads back to itself is read-only in every part', () => {
    const original = CircuitJsonPcbPrimitiveBuilder.buildInteraction
    CircuitJsonPcbPrimitiveBuilder.buildInteraction = function (...args) {
        const model = original.apply(this, args)
        for (const primitive of model.primitives) {
            primitive.owner = { model, siblings: [primitive, [{ model }]] }
        }
        return model
    }
    try {
        const model = PcbInteractionPrimitiveModel.buildGeometry(
            CircuitJsonDocumentContext.prepare(connectedBoard())
        )
        const [primitive] = model.primitives
        assert.equal(primitive.owner.model, model)
        assert.ok(Object.isFrozen(primitive.owner.siblings[1][0]))
        assert.ok([...reachable(model)].every(Object.isFrozen))
    } finally {
        CircuitJsonPcbPrimitiveBuilder.buildInteraction = original
    }
})

test('rows returns the element rows of arrays and wrappers', () => {
    const { rows } = CircuitJsonPcbPrimitiveIndex
    const elements = connectedBoard()
    assert.equal(rows(elements), elements)
    assert.equal(rows({ elements }), elements)
    assert.equal(rows({ circuitJson: elements }), elements)
    assert.equal(rows({ circuitJson: [], elements }), elements)
    assert.equal(rows({ elements: 'none', circuitJson: elements }), elements)

    // Fields of the array itself are no rows.
    const hybrid = Object.assign([...elements], { fileName: 'board.json' })
    for (const model of [hybrid, { elements: hybrid }]) {
        const result = rows(model)
        assert.notEqual(result, hybrid)
        assert.equal(Object.hasOwn(result, 'fileName'), false)
        assert.deepEqual(result, elements)
        assert.ok(result.every((row, slot) => row === elements[slot]))
    }

    for (const model of [null, undefined, 7, 'board', {}, { elements: 1 }]) {
        assert.deepEqual(rows(model), [])
    }
    assert.equal(CircuitJsonPcbPrimitiveBuilder.elements(elements), elements)
})

test('rows leaves unusual arrays to the checks of their reader', () => {
    const { rows } = CircuitJsonPcbPrimitiveIndex
    const sparse = [BOARD]
    sparse[2] = BOARD
    class Rows extends Array {}
    let reads = 0
    const computed = [BOARD]
    Object.defineProperty(computed, '1', {
        enumerable: true,
        get: () => (reads += 1)
    })
    const wrapper = Object.defineProperty({}, 'elements', {
        enumerable: true,
        get: () => (reads += 1)
    })
    for (const model of [sparse, Rows.from([BOARD]), computed]) {
        assert.equal(rows(model), model)
    }
    assert.deepEqual(rows(wrapper), [])
    assert.equal(reads, 0)
})
