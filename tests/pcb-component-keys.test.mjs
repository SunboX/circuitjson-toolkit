import assert from 'node:assert/strict'
import test from 'node:test'
import {
    CircuitJsonPcbPrimitiveBuilder,
    CircuitJsonPcbSvgRenderer
} from '../src/extensions.mjs'
import { PcbInteractionIndex } from '../src/interaction.mjs'

/**
 * Builds a board with one pad per part. Parts may share a reference.
 * @param {[string, string][]} parts Component id and reference of every part.
 * @returns {object[]}
 */
function createBoard(parts) {
    return [
        {
            type: 'pcb_board',
            pcb_board_id: 'board',
            center: { x: 0, y: 0 },
            width: 100,
            height: 20
        },
        ...parts.flatMap(([id, name], index) => {
            const x = index * 10 - 40
            return [
                {
                    type: 'source_component',
                    source_component_id: 'source_' + id,
                    name,
                    ftype: 'simple_chip'
                },
                {
                    type: 'pcb_component',
                    pcb_component_id: id,
                    source_component_id: 'source_' + id,
                    center: { x, y: 0 },
                    layer: 'top',
                    rotation: 0,
                    width: 4,
                    height: 4
                },
                {
                    type: 'pcb_smtpad',
                    pcb_smtpad_id: 'pad_' + id,
                    pcb_component_id: id,
                    shape: 'rect',
                    x,
                    y: 0,
                    width: 2,
                    height: 2,
                    layer: 'top'
                }
            ]
        })
    ]
}

const LOGOS = [
    ['logo_a', 'LOGO'],
    ['r_1', 'R1'],
    ['logo_b', 'LOGO']
]

test('component keys keep single references and separate repeated ones', () => {
    const board = createBoard(LOGOS)
    const byType = (type) => board.filter((row) => row.type === type)

    assert.deepEqual(
        CircuitJsonPcbPrimitiveBuilder.resolveComponentKeys(
            byType('pcb_component'),
            byType('source_component')
        ),
        [
            { key: 'logo_a', reference: 'LOGO' },
            { key: 'R1', reference: 'R1' },
            { key: 'logo_b', reference: 'LOGO' }
        ]
    )
})

test('component keys occur once even when ids are missing, shared or taken', () => {
    const cases = [
        [
            [{ reference: 'M' }, { reference: 'M' }, { reference: 'M' }],
            ['M', 'M#2', 'M#3']
        ],
        [
            [
                { reference: 'M', id: 'same' },
                { reference: 'M', id: 'same' }
            ],
            ['same', 'same#2']
        ],
        [
            [
                { reference: 'M', id: 'R1' },
                { reference: 'M', id: 'other' },
                { reference: 'R1', id: 'third' }
            ],
            ['R1#2', 'other', 'R1']
        ]
    ]
    for (const [parts, expected] of cases) {
        assert.deepEqual(
            CircuitJsonPcbPrimitiveBuilder.distinctComponentKeys(parts),
            expected
        )
    }
})

test('component keys fall back to ids and positions without a name', () => {
    assert.deepEqual(
        CircuitJsonPcbPrimitiveBuilder.resolveComponentKeys([
            { pcb_component_id: 'only_id' },
            {},
            { name: ' U1 ' }
        ]),
        [
            { key: 'only_id', reference: 'only_id' },
            { key: 'Component 2', reference: 'Component 2' },
            { key: 'U1', reference: 'U1' }
        ]
    )
    assert.deepEqual(
        CircuitJsonPcbPrimitiveBuilder.resolveComponentKeys(null),
        []
    )
})

test('hits on parts with one reference name the part that was hit', () => {
    const index = PcbInteractionIndex.create(createBoard(LOGOS))
    const keysAt = (x) => [
        ...new Set(
            index
                .hitTest({ x, y: 0 }, { tolerance: 0 })
                .map((hit) => hit.componentKey)
                .filter(Boolean)
        )
    ]

    assert.deepEqual(keysAt(-40), ['logo_a'])
    assert.deepEqual(keysAt(-30), ['R1'])
    assert.deepEqual(keysAt(-20), ['logo_b'])
})

test('drawings separate parts with one reference and still show it', () => {
    const board = createBoard(LOGOS)
    const { components } = CircuitJsonPcbPrimitiveBuilder.build(board)
    assert.deepEqual(
        components.map(({ componentKey, designator }) => [
            componentKey,
            designator
        ]),
        [
            ['logo_a', 'LOGO'],
            ['R1', 'R1'],
            ['logo_b', 'LOGO']
        ]
    )

    const svg = CircuitJsonPcbSvgRenderer.render(board, {
        showComponentLabels: true
    })
    assert.match(svg, /data-component-key="logo_a"/)
    assert.match(svg, /data-component-key="logo_b"/)
    assert.doesNotMatch(svg, /data-component-key="LOGO"/)
    assert.doesNotMatch(svg, />logo_[ab]</)
})
