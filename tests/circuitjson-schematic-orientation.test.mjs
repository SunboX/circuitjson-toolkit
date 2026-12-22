import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonDocument } from '../src/core/CircuitJsonDocument.mjs'
import { CircuitJsonDocumentContext } from '../src/core/context/CircuitJsonDocumentContext.mjs'
import { CircuitJsonSchematicSvgRenderer } from '../src/ui/CircuitJsonSchematicSvgRenderer.mjs'
import { SchematicSvgRenderer } from '../src/ui/SchematicSvgRenderer.mjs'

/**
 * Creates an invented sheet with one row of every drawn kind.
 * @param {1 | -1} up `1` for rows that count `y` up, `-1` for the same sheet in rows that count it down.
 * @param {string} [software] Program that wrote the rows.
 * @returns {object[]} CircuitJSON rows.
 */
function createSheet(up, software) {
    const at = (x, y) => ({ x, y: up * y })
    const angles = (start, end) => ({
        start_angle_degrees: up * start,
        end_angle_degrees: up * end
    })
    const port = (id, x, y, side) => ({
        type: 'schematic_port',
        schematic_port_id: id,
        source_port_id: 'source_' + id,
        schematic_component_id: 'c1',
        center: at(x, y),
        facing_direction: side,
        display_pin_label: id.toUpperCase(),
        distance_from_component_edge: 0.4
    })

    return [
        ...(software
            ? [
                  {
                      type: 'source_project_metadata',
                      software_used_string: software
                  }
              ]
            : []),
        {
            type: 'source_component',
            source_component_id: 's1',
            ftype: 'simple_chip',
            name: 'U1'
        },
        {
            type: 'schematic_component',
            schematic_component_id: 'c1',
            source_component_id: 's1',
            center: at(0, 0),
            size: { width: 4, height: 2 }
        },
        port('north', 1, 1.4, 'up'),
        port('south', -1, -1.4, 'down'),
        port('west', -2.4, 0.5, 'left'),
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            junctions: [at(1, 3)],
            edges: [
                { from: at(1, 1.4), to: at(1, 3) },
                { from: at(1, 3), to: at(5, 3) }
            ]
        },
        {
            type: 'schematic_line',
            x1: 5,
            y1: up * 3,
            x2: 5,
            y2: up * 5
        },
        { type: 'schematic_rect', center: at(7, 4), width: 2, height: 1 },
        { type: 'schematic_circle', center: at(7, 1), radius: 0.5 },
        {
            type: 'schematic_path',
            points: [at(6, -1), at(8, -1), at(8, -3)]
        },
        {
            type: 'schematic_arc',
            center: at(3, -4),
            radius: 1,
            direction: 'counterclockwise',
            ...angles(0, 90)
        },
        {
            type: 'schematic_arc',
            center: at(5, -4),
            radius: 1,
            direction: 'clockwise',
            ...angles(200, 45)
        },
        {
            type: 'schematic_arc',
            start: at(-6, -4),
            mid: at(-5, -3),
            end: at(-4, -4)
        },
        {
            type: 'schematic_text',
            schematic_text_id: 'text_1',
            text: 'UPRIGHT',
            position: at(-4, 5),
            anchor: 'top_left',
            rotation: 90,
            font_size: 0.4
        },
        {
            type: 'schematic_text',
            schematic_text_id: 'text_2',
            text: 'TURNED',
            position: at(-6, 2),
            anchor: 'bottom_right',
            ccw_rotation: up * 30,
            font_size: 0.4
        },
        {
            type: 'schematic_net_label',
            schematic_net_label_id: 'label_1',
            source_net_id: 'n1',
            center: at(5, 5.5),
            anchor_position: at(5, 5),
            anchor_side: 'bottom',
            text: 'VCC'
        },
        {
            type: 'schematic_group',
            schematic_group_id: 'group_1',
            center: at(0, 0),
            width: 8,
            height: 6,
            name: 'Logic'
        },
        {
            type: 'schematic_voltage_probe',
            schematic_voltage_probe_id: 'probe_1',
            schematic_trace_id: 'trace_1',
            position: at(3, 3),
            name: 'V1'
        },
        {
            type: 'schematic_debug_object',
            shape: 'line',
            label: 'debug',
            start: at(-7, -1),
            end: at(-5, 0)
        },
        {
            type: 'schematic_table',
            schematic_table_id: 'table_1',
            anchor_position: at(-9, 6),
            anchor: 'top_left',
            column_widths: [2, 2],
            row_heights: [1, 2]
        },
        ...['FIRST', 'SECOND'].map((text, row) => ({
            type: 'schematic_table_cell',
            schematic_table_cell_id: 'cell_' + row,
            schematic_table_id: 'table_1',
            start_row_index: row,
            end_row_index: row,
            start_column_index: 0,
            end_column_index: 1,
            center: at(-7, row ? 4 : 5.5),
            width: 4,
            height: row ? 2 : 1,
            vertical_align: 'top',
            text
        }))
    ]
}

/**
 * Returns the position of a drawn text.
 * @param {string} markup SVG markup.
 * @param {string} text Visible text.
 * @returns {{ x: number, y: number, tag: string }} Position and opening tag.
 */
function drawnText(markup, text) {
    const tag = markup.match(
        new RegExp('<text [^>]*>(?=' + text + '</text>)')
    )?.[0]
    assert.ok(tag, text)
    const number = (name) =>
        Number(tag.match(new RegExp(' ' + name + '="([^"]*)"'))?.[1])
    return { x: number('x'), y: number('y'), tag }
}

test('a sheet that counts y up is drawn like the same sheet that counts it down', () => {
    for (const render of [
        SchematicSvgRenderer.render,
        CircuitJsonSchematicSvgRenderer.render
    ]) {
        const down = render(createSheet(-1, 'KiCad'))
        const up = render(createSheet(1, 'invented-tool'))

        assert.doesNotMatch(down, /data-schematic-y-sum/)
        assert.match(up, /<svg [^>]*data-schematic-y-sum="0"/)
        assert.equal(up.replace(' data-schematic-y-sum="0"', ''), down)
    }
})

test('a sheet that counts y up has its upper edge at the top', () => {
    const markup = SchematicSvgRenderer.render(createSheet(1))
    const upper = drawnText(markup, 'UPRIGHT')
    const first = drawnText(markup, 'FIRST')
    const second = drawnText(markup, 'SECOND')

    assert.equal(upper.y, -5)
    assert.equal(first.y, -6)
    assert.equal(second.y, -5)
    assert.match(markup, /x1="1" y1="-1\.4" x2="1" y2="-3"/)
    // A quarter turn from east to north, counter-clockwise on the page.
    assert.match(markup, /d="M 4 4 A 1 1 0 0 0 3 3"/)
    // Pin names stay inside of the box, below the upper and above the lower edge.
    assert.ok(drawnText(markup, 'NORTH').y < 0)
    assert.match(markup, /class="schematic-port__pin" x1="1" y1="-1\.4"/)
    assert.match(markup, /x2="1" y2="-1"/)
    assert.match(markup, /x1="-1" y1="1\.4" x2="-1" y2="1"/)
})

test('texts of a sheet that counts y up stay readable', () => {
    const markup = SchematicSvgRenderer.render(createSheet(1))
    const upright = drawnText(markup, 'UPRIGHT').tag
    const turned = drawnText(markup, 'TURNED').tag

    assert.match(upright, /text-anchor="start" dominant-baseline="hanging"/)
    // `rotation` turns clockwise on the page, `ccw_rotation` the other way.
    assert.match(upright, /rotate\(90 -4 -5\)/)
    assert.match(turned, /rotate\(-30 -6 -2\)/)
    assert.doesNotMatch(markup, /scale\(/)
})

test('rows of the KiCad and Altium tools are drawn as they count', () => {
    for (const software of ['KiCad', 'Altium Designer']) {
        const rows = createSheet(1, software)
        const document = {
            schema: 'ecad-toolkit.document.v1',
            model: rows.filter((row) =>
                ['source_project_metadata', 'schematic_text'].includes(row.type)
            ),
            source: { format: 'circuitjson' }
        }
        for (const markup of [
            CircuitJsonSchematicSvgRenderer.render(rows),
            SchematicSvgRenderer.render(rows),
            SchematicSvgRenderer.render(document),
            SchematicSvgRenderer.render(
                CircuitJsonDocumentContext.prepare(rows)
            )
        ]) {
            assert.doesNotMatch(markup, /data-schematic-y-sum/)
            assert.equal(drawnText(markup, 'UPRIGHT').y, 5)
        }
    }
})

test('the source of a document counts for each of its sheets', () => {
    const sheets = ['a', 'b'].map((id, sheet_index) => ({
        type: 'schematic_sheet',
        schematic_sheet_id: id,
        sheet_index
    }))
    const text = (id, y) => ({
        type: 'schematic_text',
        schematic_text_id: 'text_' + id,
        schematic_sheet_id: id,
        text: 'SHEET ' + id,
        position: { x: 1, y },
        font_size: 1
    })
    const model = [...sheets, text('a', 2), text('b', 3)]

    for (const [source, sign] of [
        [{ format: 'kicad' }, 1],
        [{ format: 'altium' }, 1],
        [{ format: 'circuitjson' }, -1]
    ]) {
        const context = CircuitJsonDocumentContext.prepare({
            schema: 'ecad-toolkit.document.v1',
            model,
            source
        })
        for (const [sheetId, y] of [
            ['a', 2],
            ['b', 3]
        ]) {
            const markup = SchematicSvgRenderer.render(context, { sheetId })
            assert.equal(drawnText(markup, 'SHEET ' + sheetId).y, sign * y)
        }
    }

    const metadata = {
        type: 'source_project_metadata',
        software_used_string: 'KiCad'
    }
    const markup = SchematicSvgRenderer.render([metadata, ...model], {
        sheetId: 'b'
    })
    assert.equal(drawnText(markup, 'SHEET b').y, 3)
})

test('a sheet of stated size keeps its area', () => {
    const rows = [
        {
            type: 'schematic_sheet',
            schematic_sheet_id: 'sheet_1',
            width: 30,
            height: 20
        },
        {
            type: 'schematic_text',
            schematic_text_id: 'text_1',
            text: 'TOP',
            position: { x: 3, y: '18mm' },
            font_size: 1
        }
    ]
    const markup = SchematicSvgRenderer.render(rows)

    assert.match(markup, /viewBox="-1\.8 -1\.8 33\.6 23\.6"/)
    assert.match(markup, /data-schematic-y-sum="20"/)
    assert.equal(drawnText(markup, 'TOP').y, 2)
})

test('an arc without a direction runs along its growing angles', () => {
    const arc = (fields) => [
        { type: 'schematic_arc', center: { x: 0, y: 0 }, radius: 2, ...fields }
    ]
    const upperRight = /d="M 2 0 A 2 2 0 0 0 0 -2"/

    for (const render of [
        SchematicSvgRenderer.render,
        CircuitJsonSchematicSvgRenderer.render
    ]) {
        assert.match(render(arc({ start_angle: 0, end_angle: 90 })), upperRight)
        assert.match(
            render(arc({ start_angle_degrees: 0, end_angle_degrees: 90 })),
            upperRight
        )
    }
})

test('hosts get rows at the places of the drawing', () => {
    const rows = createSheet(1)
    const before = structuredClone(rows)
    const drawn = CircuitJsonSchematicSvgRenderer.drawnRows(rows, 10)
    const find = (list, type) => list.find((row) => row.type === type)

    assert.deepEqual(rows, before)
    assert.equal(find(drawn, 'source_component'), rows[0])
    assert.deepEqual(find(drawn, 'schematic_line').y1, 7)
    assert.deepEqual(find(drawn, 'schematic_trace').edges[1], {
        from: { x: 1, y: 7 },
        to: { x: 5, y: 7 }
    })
    assert.equal(find(drawn, 'schematic_text').rotation, 90)
    assert.equal(CircuitJsonSchematicSvgRenderer.drawnRows(rows, null), rows)
})

test('cells follow the rows of their table down the page', () => {
    const table = (anchor, software) => [
        ...(software
            ? [
                  {
                      type: 'source_project_metadata',
                      software_used_string: software
                  }
              ]
            : []),
        {
            type: 'schematic_table',
            schematic_table_id: 'table_1',
            anchor_position: { x: 0, y: 10 },
            anchor,
            column_widths: [4],
            row_heights: [1, 2]
        },
        ...[0, 1].map((row) => ({
            type: 'schematic_table_cell',
            schematic_table_cell_id: 'cell_' + row,
            schematic_table_id: 'table_1',
            row,
            column: 0,
            text: 'ROW ' + row
        }))
    ]
    const rowsAt = (model) =>
        model
            .filter((row) => row.type === 'schematic_table_cell')
            .map((cell) => cell.center.y)

    for (const [anchor, up, down] of [
        ['top_left', [9.5, 8], [10.5, 12]],
        ['center', [11, 9.5], [9, 10.5]],
        ['bottom_right', [12.5, 11], [7.5, 9]]
    ]) {
        for (const owned of [false, true]) {
            const normalize = (rows, options) =>
                rowsAt(
                    CircuitJsonDocument.normalizeModel(rows, {
                        owned,
                        ...options
                    })
                )
            assert.deepEqual(normalize(table(anchor)), up)
            assert.deepEqual(normalize(table(anchor, 'KiCad')), down)
            assert.deepEqual(normalize(table(anchor), { yAxis: 'down' }), down)
        }
    }

    const imported = Object.assign(table('top_left'), { format: 'kicad' })
    assert.deepEqual(
        rowsAt(CircuitJsonDocumentContext.prepare(imported).model),
        [10.5, 12]
    )
})
