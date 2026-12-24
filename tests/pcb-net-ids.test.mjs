import assert from 'node:assert/strict'
import test from 'node:test'
import {
    CircuitJsonPcbSvgRenderer,
    PcbInteractionPrimitiveModel
} from '../src/extensions.mjs'

/**
 * Builds a board with one copper area per row.
 * @param {object[]} nets Net rows.
 * @param {object[]} areas Net fields of the copper areas, by id.
 * @returns {object[]}
 */
function createBoard(nets, areas) {
    return Object.assign(
        [
            {
                type: 'pcb_board',
                pcb_board_id: 'board_1',
                center: { x: 0, y: 0 },
                width: 20,
                height: 4,
                num_layers: 2
            },
            ...nets,
            ...areas.map((fields, index) => ({
                type: 'pcb_copper_pour',
                pcb_copper_pour_id: `area_${index + 1}`,
                shape: 'polygon',
                layer: 'top',
                points: [
                    { x: index * 3 - 9, y: -1 },
                    { x: index * 3 - 7, y: -1 },
                    { x: index * 3 - 7, y: 1 },
                    { x: index * 3 - 9, y: 1 }
                ],
                ...fields
            }))
        ],
        { fileName: 'areas.json', kind: 'pcb', sourceFormat: 'circuitjson' }
    )
}

/**
 * Returns names and ids of the nets that the copper areas belong to.
 * @param {object[]} board Board rows.
 * @returns {string[][]}
 */
function netsOfAreas(board) {
    return PcbInteractionPrimitiveModel.build(board)
        .primitives.filter((primitive) => primitive.kind === 'zone')
        .map(({ id, netName, sourceNetId, pcbNetId }) => [
            id,
            netName,
            sourceNetId || pcbNetId || ''
        ])
}

const SOURCE_NETS = [
    { type: 'source_net', source_net_id: 'net_1', name: 'SIG' },
    { type: 'source_net', source_net_id: 'net_2', name: 'SIG_2' }
]

test('Copper areas belong to the net of their id, whatever name they state', () => {
    const board = createBoard(SOURCE_NETS, [
        { source_net_id: 'net_1', net_name: 'SIG' },
        { source_net_id: 'net_2', net_name: 'SIG' },
        { source_net_id: 'net_2' }
    ])

    assert.deepEqual(netsOfAreas(board), [
        ['area_1', 'SIG', 'net_1'],
        ['area_2', 'SIG_2', 'net_2'],
        ['area_3', 'SIG_2', 'net_2']
    ])
    assert.deepEqual(
        [
            ...CircuitJsonPcbSvgRenderer.render(board).matchAll(
                /data-net="([^"]*)"/gu
            )
        ].map(([, name]) => name),
        ['SIG', 'SIG_2', 'SIG_2']
    )
})

test('A PCB net id goes before a name as well', () => {
    const board = createBoard(
        [
            { type: 'pcb_net', pcb_net_id: 'pcb_net_1', name: 'SIG' },
            { type: 'pcb_net', pcb_net_id: 'pcb_net_2', name: 'SIG_2' }
        ],
        [{ pcb_net_id: 'pcb_net_2', net_name: 'SIG' }]
    )

    assert.deepEqual(netsOfAreas(board), [['area_1', 'SIG_2', 'pcb_net_2']])
})

test('Copper areas without a known id belong to the net with their name', () => {
    const board = createBoard(SOURCE_NETS, [
        { net_name: 'SIG_2' },
        { source_net_id: 'net_9', net_name: 'SIG' },
        { source_net_id: 'net_9', net_name: 'OTHER' }
    ])

    assert.deepEqual(netsOfAreas(board), [
        ['area_1', 'SIG_2', 'net_2'],
        ['area_2', 'SIG', 'net_1'],
        ['area_3', 'OTHER', 'net_9']
    ])
})

test('A net may have the id of another net as its name', () => {
    const board = createBoard(
        [
            { type: 'source_net', source_net_id: 'net_1', name: 'SIG' },
            { type: 'source_net', source_net_id: 'net_2', name: 'net_1' }
        ],
        [
            { source_net_id: 'net_1' },
            { source_net_id: 'net_2' },
            { net_name: 'net_1' }
        ]
    )

    assert.deepEqual(netsOfAreas(board), [
        ['area_1', 'SIG', 'net_1'],
        ['area_2', 'net_1', 'net_2'],
        ['area_3', 'net_1', 'net_2']
    ])
})
