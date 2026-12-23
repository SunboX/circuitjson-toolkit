import assert from 'node:assert/strict'
import test from 'node:test'

import { CircuitJsonCopperLayers } from '../src/core/CircuitJsonCopperLayers.mjs'
import { CircuitJsonPcbPrimitiveBuilder } from '../src/core/CircuitJsonPcbPrimitiveBuilder.mjs'
import { Parser } from '../src/parser.mjs'

/**
 * Builds a made-up board with copper of every kind on one layer.
 * @param {unknown} layer Name of the layer.
 * @returns {object[]}
 */
function rows(layer) {
    return [
        {
            type: 'pcb_board',
            pcb_board_id: 'board',
            center: { x: 0, y: 0 },
            width: 40,
            height: 40,
            thickness: 1.6,
            num_layers: 12,
            material: 'fr4'
        },
        {
            type: 'pcb_port',
            pcb_port_id: 'port',
            source_port_id: 'source_port',
            pcb_component_id: 'part',
            x: 0,
            y: 0,
            layers: [layer]
        },
        {
            type: 'pcb_smtpad',
            pcb_smtpad_id: 'pad',
            pcb_component_id: 'part',
            pcb_port_id: 'port',
            shape: 'rect',
            x: 0,
            y: 0,
            width: 4,
            height: 2,
            layer
        },
        {
            type: 'pcb_trace',
            pcb_trace_id: 'trace',
            source_trace_id: 'source_trace',
            route: [
                { route_type: 'wire', x: 0, y: 0, width: 0.2, layer },
                { route_type: 'wire', x: 5, y: 0, width: 0.2, layer },
                {
                    route_type: 'via',
                    x: 5,
                    y: 0,
                    from_layer: layer,
                    to_layer: 'bottom'
                }
            ]
        },
        {
            type: 'pcb_copper_pour',
            pcb_copper_pour_id: 'pour',
            shape: 'polygon',
            layer,
            points: [
                { x: 0, y: 5 },
                { x: 5, y: 5 },
                { x: 5, y: 9 }
            ]
        },
        {
            type: 'pcb_via',
            pcb_via_id: 'via',
            x: 5,
            y: 0,
            outer_diameter: 0.6,
            hole_diameter: 0.3,
            layers: [layer, 'bottom']
        }
    ]
}

/**
 * Opens a made-up file as an app does, which accepts more than the schema.
 * @param {object[]} model CircuitJSON rows.
 * @returns {object[]}
 */
function parse(model) {
    return Parser.parse(
        { fileName: 'made.circuit.json', data: JSON.stringify(model) },
        { extensions: 'full' }
    ).model
}

/**
 * Opens a made-up board and collects the layers of its copper.
 * @param {unknown} layer Name of the layer.
 * @returns {{ layers: string[], model: object[] }}
 */
function open(layer) {
    const model = parse(rows(layer))
    const byType = (type) => model.find((row) => row.type === type)
    const { route } = byType('pcb_trace')
    return {
        model,
        layers: [
            byType('pcb_port').layers[0],
            byType('pcb_smtpad').layer,
            route[0].layer,
            route[2].from_layer,
            byType('pcb_copper_pour').layer,
            byType('pcb_via').layers[0]
        ]
    }
}

test('copper on inner layers without a name in CircuitJSON stays inside', () => {
    for (const [name, expected] of [
        ['inner8', 'inner8'],
        ['inner9', 'inner8'],
        ['inner30', 'inner8'],
        ['In3.Cu', 'inner3'],
        ['In10.Cu', 'inner8']
    ]) {
        assert.deepEqual(open(name).layers, Array(6).fill(expected), name)
    }
})

test('the outer layers keep their names', () => {
    assert.deepEqual(open('top').layers, Array(6).fill('top'))
    assert.deepEqual(open('bottom').layers, Array(6).fill('bottom'))
})

test('rows on several deep layers name the last one once', () => {
    const model = rows('top')
    model.at(-1).layers = ['inner9', 'inner10', 'bottom']

    assert.deepEqual(parse(model).at(-1).layers, ['inner8', 'bottom'])
})

test('the board view lists deep copper below the outer layers', () => {
    const { model } = open('inner12')
    const view = CircuitJsonPcbPrimitiveBuilder.build(model)
    const copper = view.primitives.filter(({ id }) =>
        /pad|trace|pour/u.test(String(id))
    )

    assert.deepEqual(
        view.layers.map(({ key }) => key),
        [
            'top',
            ...Array.from({ length: 8 }, (_, place) => 'inner' + (place + 1)),
            'bottom'
        ]
    )
    assert.ok(copper.every(({ layer }) => layer !== 'top'))
})

test('names of inner layers end at the last one of the schema', () => {
    assert.equal(CircuitJsonCopperLayers.innerName('inner1'), 'inner1')
    assert.equal(CircuitJsonCopperLayers.innerName('inner99'), 'inner8')
    for (const name of ['top', 'inner', 'inner0', 'dinner9', '', null, {}]) {
        assert.equal(CircuitJsonCopperLayers.innerName(name), '')
    }
})
