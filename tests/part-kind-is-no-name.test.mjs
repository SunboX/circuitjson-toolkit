import assert from 'node:assert/strict'
import test from 'node:test'

import { CircuitJsonBomBuilder } from '../src/core/CircuitJsonBomBuilder.mjs'
import { CircuitJsonManufacturingBuilder } from '../src/core/CircuitJsonManufacturingBuilder.mjs'

/**
 * Builds one invented part with the symbol that draws it.
 * @param {string} name Reference of the part.
 * @param {Record<string, unknown>} fields Fields of the source component.
 * @param {string} [symbolName] Name of the symbol on the sheet.
 * @returns {object[]} Source and schematic component.
 */
function part(name, fields, symbolName) {
    return [
        {
            type: 'source_component',
            source_component_id: `source_${name}`,
            name,
            ftype: 'simple_chip',
            ...fields
        },
        {
            type: 'schematic_component',
            schematic_component_id: `schematic_${name}`,
            source_component_id: `source_${name}`,
            center: { x: 0, y: 0 },
            size: { width: 1, height: 1 },
            ...(symbolName === undefined ? {} : { symbol_name: symbolName })
        }
    ]
}

/**
 * Reduces BOM rows to the texts of their columns.
 * @param {object[]} model CircuitJSON model.
 * @returns {string[][]} Designators, footprint, and source of every row.
 */
function columns(model) {
    return CircuitJsonBomBuilder.build(model).map((row) => [
        row.designators.join(' '),
        row.pattern,
        row.source
    ])
}

test('the kind of a part is no footprint in the BOM', () => {
    const [row] = CircuitJsonBomBuilder.build(part('U1', {}))

    assert.equal(row.pattern, '')
    assert.equal(row.source, '')
    // Hosts still learn the kind from the fields that state it.
    assert.equal(row.sourceFtype, 'simple_chip')
    assert.equal(row.componentIcon, 'chip')
})

test('parts without a part number are listed with their symbol', () => {
    assert.deepEqual(
        columns([
            ...part('U1', { manufacturer_part_number: '' }, 'EVEN_GATE'),
            ...part('U2', {}, ' EVEN_GATE '),
            ...part('U3', {}, 'ODD_GATE'),
            ...part('U4', { manufacturer_part_number: 'PN-4' }, 'ODD_GATE'),
            ...part('U5', {}, '')
        ]),
        [
            ['U1 U2', '', 'EVEN_GATE'],
            ['U3', '', 'ODD_GATE'],
            ['U4', '', 'PN-4'],
            ['U5', '', '']
        ]
    )
})

test('the units of one part share its symbol', () => {
    const [source, first] = part('U1', {}, 'TWO_UNITS')

    assert.deepEqual(
        columns([
            source,
            first,
            {
                ...first,
                schematic_component_id: 'schematic_U1_b',
                symbol_name: 'OTHER_VIEW'
            }
        ]),
        [['U1', '', 'TWO_UNITS']]
    )
})

test('an empty text does not hide the next column source', () => {
    assert.deepEqual(
        columns(
            part('U1', {
                footprint: '',
                package: ' ',
                package_name: 'PACK_8',
                manufacturer_part_number: '',
                supplier_part_number: 'SUP-1'
            })
        ),
        [['U1', 'PACK_8', 'SUP-1']]
    )
})

/**
 * Builds the manufacturing data of invented parts, each placed on a board.
 * @param {Record<string, unknown>[]} parts Fields of the source components.
 * @returns {{ source: object[], result: object }} Source components and built data.
 */
function placed(parts) {
    const source = parts.map((fields, index) => part('U' + index, fields)[0])
    return {
        source,
        result: CircuitJsonManufacturingBuilder.build(
            source.flatMap((component, index) => [
                component,
                {
                    type: 'pcb_component',
                    pcb_component_id: `pcb_${index}`,
                    source_component_id: component.source_component_id,
                    center: { x: 1, y: 2 },
                    width: 1,
                    height: 1,
                    layer: 'top',
                    rotation: 0
                }
            ])
        )
    }
}

test('placements state the package or footprint, never the kind', () => {
    const { result } = placed([
        { package: 'PACK_8', footprint: 'LAND_8' },
        { footprint: 'LAND_8' },
        {}
    ])

    assert.deepEqual(
        result.pickAndPlaceRows.map((row) => row.package),
        ['PACK_8', 'LAND_8', '']
    )
})

test('placements state the same value as the BOM', () => {
    const { source, result } = placed([
        { display_value: 'UNEVEN' },
        { value: ' ', display_value: 'EVEN' },
        { resistance: 4700 },
        { capacitance: 1e-7, display_capacitance: '100nF' },
        { frequency: 16000000 },
        { voltage: 5 },
        {}
    ])
    const values = result.pickAndPlaceRows.map((row) => row.value)

    assert.deepEqual(values, [
        'UNEVEN',
        'EVEN',
        '4700',
        '1e-7',
        '16000000',
        '5',
        ''
    ])
    source.forEach((component, index) => {
        const [row] = CircuitJsonBomBuilder.build([component])
        assert.equal(values[index], row.value)
    })
})

test('the library entry of a part is no manufacturer number', () => {
    const parts = [
        { library_reference: 'Made:RES' },
        {
            library_reference: 'Made:RES',
            manufacturer_part_number: 'MADE-1'
        }
    ]

    assert.deepEqual(
        placed(parts).result.pickAndPlaceRows.map(
            (row) => row.manufacturerPartNumber
        ),
        ['', 'MADE-1']
    )
    // The bill of materials still tells where a part without a number is from.
    assert.deepEqual(
        columns([...part('R1', parts[0], 'RES'), ...part('R2', parts[1])]),
        [
            ['R1', '', 'Made:RES'],
            ['R2', '', 'MADE-1']
        ]
    )
})
