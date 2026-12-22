import assert from 'node:assert/strict'
import test from 'node:test'
import { z } from 'zod'

import { CircuitJsonUpstreamContractMerger } from '../scripts/CircuitJsonUpstreamContractMerger.mjs'
import { CircuitJsonUpstreamSchemaCompiler } from '../scripts/CircuitJsonUpstreamSchemaCompiler.mjs'
import { CircuitJsonDocument } from '../src/core/CircuitJsonDocument.mjs'
import { CircuitJsonElementValidator } from '../src/core/CircuitJsonElementValidator.mjs'
import { CircuitJsonPcbPrimitiveBuilder } from '../src/core/CircuitJsonPcbPrimitiveBuilder.mjs'
import { CircuitJsonLegacyNormalizer } from '../src/core/context/CircuitJsonLegacyNormalizer.mjs'
import { Parser } from '../src/core/Parser.mjs'

const position = { anchor_position: { x: 0, y: 0 } }
const rowsWithoutPart = [
    {
        type: 'pcb_silkscreen_text',
        pcb_silkscreen_text_id: 'text_1',
        layer: 'top',
        font: 'tscircuit2024',
        font_size: 1,
        text: 'BOARD',
        anchor_alignment: 'center',
        ...position
    },
    {
        type: 'pcb_fabrication_note_text',
        pcb_fabrication_note_text_id: 'note_1',
        layer: 'top',
        font: 'tscircuit2024',
        font_size: 1,
        text: 'NOTE',
        anchor_alignment: 'center',
        ...position
    },
    {
        type: 'pcb_fabrication_note_path',
        pcb_fabrication_note_path_id: 'path_1',
        layer: 'top',
        route: [
            { x: 0, y: 0 },
            { x: 1, y: 1 }
        ],
        stroke_width: 0.1
    },
    {
        type: 'cad_component',
        cad_component_id: 'cad_1',
        source_component_id: 'source_1',
        position: { x: 0, y: 0, z: 0 }
    }
]

/** @param {any[]} members Element schemas. @returns {any} Compiled contract with fixed variant sets. */
function compile(...members) {
    const variants = [
        ['source_component', 'ftype'],
        ['pcb_board', 'shape'],
        ['pcb_hole', 'hole_shape'],
        ['pcb_solder_paste', 'shape'],
        ['pcb_cutout', 'shape'],
        ['pcb_copper_pour', 'shape']
    ].map(([type, field]) =>
        z.object({ type: z.literal(type), [field]: z.literal('a') })
    )
    return CircuitJsonUpstreamSchemaCompiler.compile(
        z.union([
            ...variants,
            z.object({
                type: z.literal('pcb_smtpad'),
                shape: z.literal('a'),
                layer: z.literal('a')
            }),
            z.object({
                type: z.literal('pcb_plated_hole'),
                shape: z.literal('a'),
                hole_shape: z.literal('a')
            }),
            z.object({
                type: z.literal('simulation_voltage_source'),
                is_dc_source: z.literal(true),
                wave_shape: z.literal('a')
            }),
            z.object({
                type: z.literal('simulation_experiment'),
                spice_options: z.object({ method: z.literal('a') })
            }),
            ...members
        ])
    )
}

/** @param {any} current Current element. @param {any} earlier Earlier element. @returns {any} Merged schema. */
function merged(current, earlier) {
    return CircuitJsonUpstreamContractMerger.merge(
        compile(current),
        compile(earlier)
    ).schemas.example
}

test('board-level rows open without a part', () => {
    for (const row of rowsWithoutPart) {
        assert.equal(CircuitJsonDocument.isElement(row), true, row.type)
        assert.equal(
            CircuitJsonDocument.isElement({ ...row, pcb_component_id: 7 }),
            false,
            row.type
        )
    }
    const document = Parser.parse({
        fileName: 'board.circuit.json',
        data: JSON.stringify(rowsWithoutPart)
    })
    assert.deepEqual(document.model, rowsWithoutPart)
    assert.equal(document.modelSchema.version, '0.0.575')
})

test('rows of earlier versions open although the current one refuses them', () => {
    // The current version closes solder paste to fields it does not define.
    assert.equal(
        CircuitJsonDocument.isElement({
            type: 'pcb_solder_paste',
            pcb_solder_paste_id: 'paste_1',
            shape: 'circle',
            layer: 'top',
            x: 0,
            y: 0,
            radius: 1,
            source_layer: 'Paste'
        }),
        true
    )
    // Only versions between the first and the current one know this type.
    assert.equal(
        CircuitJsonElementValidator.canonicalElementTypes().includes(
            'simulation_digital_stimulus'
        ),
        true
    )
})

test('rows on every copper layer of the schema keep their layer', () => {
    const pads = ['inner1', 'inner7', 'inner8', 'bottom'].map(
        (layer, index) => ({
            type: 'pcb_smtpad',
            pcb_smtpad_id: `pad_${layer}`,
            shape: 'rect',
            layer,
            x: index,
            y: 0,
            width: 0.5,
            height: 0.5
        })
    )
    const { model } = Parser.parse({
        fileName: 'layers.circuit.json',
        data: JSON.stringify([
            {
                type: 'pcb_board',
                pcb_board_id: 'board_1',
                center: { x: 0, y: 0 },
                width: 10,
                height: 10,
                thickness: 1.6,
                num_layers: 10,
                material: 'flex'
            },
            ...pads
        ])
    })
    const prepared = CircuitJsonPcbPrimitiveBuilder.build(model)
    assert.deepEqual(
        prepared.primitives
            .filter((primitive) => primitive.kind === 'pad')
            .map((primitive) => primitive.layer),
        pads.map((pad) => pad.layer)
    )
    assert.equal(prepared.layers.length, 10)
    assert.equal(prepared.layers.at(-2).key, 'inner8')
    // Models handed over without parsing take the way of older files.
    const texts = pads.map(({ layer }) => ({ type: 'pcb_copper_text', layer }))
    assert.deepEqual(
        CircuitJsonLegacyNormalizer.normalize(texts).map((text) => text.layer),
        pads.map((pad) => pad.layer)
    )
})

test('drawings show board-level texts and areas of newer versions', () => {
    const outline = [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 0, y: 2 }
    ]
    const { model } = Parser.parse({
        fileName: 'drawing.circuit.json',
        data: JSON.stringify([
            ...rowsWithoutPart,
            {
                type: 'pcb_keepout',
                pcb_keepout_id: 'keepout_1',
                shape: 'outline',
                outline,
                stroke_width: 0.1,
                layers: ['top']
            },
            {
                type: 'pcb_solder_paste',
                pcb_solder_paste_id: 'paste_1',
                shape: 'polygon',
                layer: 'top',
                points: outline
            }
        ])
    })
    const { primitives } = CircuitJsonPcbPrimitiveBuilder.build(model)
    const kinds = primitives.map((primitive) => primitive.kind)
    for (const kind of [
        'silkscreen_text',
        'fabrication',
        'keepout',
        'solder-paste'
    ]) {
        assert.equal(kinds.includes(kind), true, kind)
    }
    for (const kind of ['keepout', 'solder-paste']) {
        const area = primitives.find((primitive) => primitive.kind === kind)
        assert.equal(area.points.length, 3, kind)
    }
    assert.equal(
        primitives.every((primitive) => !primitive.componentId),
        true
    )
})

test('a merged field is required only if every version requires it', () => {
    const type = z.literal('example')
    assert.deepEqual(
        merged(
            z.object({ type, kept: z.string(), eased: z.string().optional() }),
            z.object({ type, kept: z.string(), eased: z.string() })
        ),
        ['o', { eased: ['?', 's'], kept: 's', type: ['l', 'example'] }]
    )
})

test('a field one version does not know may be missing or hold anything', () => {
    const type = z.literal('example')
    assert.deepEqual(
        merged(
            z.object({ type, added: z.number() }),
            z.object({ type, removed: z.number() })
        ),
        ['o', { type: ['l', 'example'] }]
    )
})

test('merged values, checks, and limits cover both versions', () => {
    const type = z.literal('example')
    assert.deepEqual(
        merged(
            z.object({
                type,
                layer: z.enum(['top', 'inner']),
                name: z.string().trim().min(1),
                points: z.array(z.number()).min(2),
                width: z.number().finite()
            }),
            z.object({
                type,
                layer: z.enum(['top', 'bottom']),
                name: z.string(),
                points: z.array(z.number()).min(3),
                width: z.union([z.string(), z.number()])
            })
        ),
        [
            'o',
            {
                layer: ['e', ['top', 'inner', 'bottom']],
                name: 's',
                points: ['A', 'n', 2, null],
                type: ['l', 'example'],
                width: ['u', ['n', [['finite']]], 's', 'n']
            }
        ]
    )
})

test('variants with the same fixed values are merged with each other', () => {
    const type = z.literal('example')
    const circle = { type, shape: z.literal('circle') }
    assert.deepEqual(
        merged(
            z.union([
                z.object({ ...circle, radius: z.number().optional() }),
                z.object({ type, shape: z.literal('rect'), width: z.number() })
            ]),
            z.object({ ...circle, radius: z.number() })
        ),
        [
            'u',
            [
                'o',
                {
                    radius: ['?', 'n'],
                    shape: ['l', 'circle'],
                    type: ['l', 'example']
                }
            ],
            [
                'o',
                {
                    shape: ['l', 'rect'],
                    type: ['l', 'example'],
                    width: 'n'
                }
            ]
        ]
    )
})

test('rules between fields are listed when the runtime does not repeat them', () => {
    const contract = compile(
        z
            .object({ type: z.literal('example'), size: z.number() })
            .strict()
            .superRefine(() => {})
    )
    assert.deepEqual(contract.uncheckedRules, ['example'])
    assert.deepEqual(contract.schemas.example, [
        'o',
        { size: 'n', type: ['l', 'example'] }
    ])
})
