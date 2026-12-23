import assert from 'node:assert/strict'
import test from 'node:test'
import { PcbInteractionPrimitiveModel } from '../src/core/PcbInteractionPrimitiveModel.mjs'
import { CircuitJsonDocumentContext } from '../src/core/context/CircuitJsonDocumentContext.mjs'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'
import { PcbSvgRenderer } from '../src/ui/PcbSvgRenderer.mjs'

/**
 * Creates an invented board from y 0 to 20 with parts near its upper edge.
 * @param {string} [software] Program that wrote the rows.
 * @returns {object[]} CircuitJSON rows.
 */
function createBoard(software) {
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
            type: 'pcb_board',
            pcb_board_id: 'board_1',
            center: { x: 15, y: 10 },
            width: 30,
            height: 20
        },
        {
            type: 'source_component',
            source_component_id: 's1',
            ftype: 'simple_chip',
            name: 'U1'
        },
        {
            type: 'pcb_component',
            pcb_component_id: 'c1',
            source_component_id: 's1',
            center: { x: 5, y: 16 },
            width: 4,
            height: 2,
            rotation: 0,
            layer: 'top'
        },
        {
            type: 'pcb_smtpad',
            pcb_smtpad_id: 'pad_1',
            pcb_component_id: 'c1',
            shape: 'rotated_rect',
            x: 5,
            y: 16,
            width: 3,
            height: 1,
            ccw_rotation: 30,
            layer: 'top'
        },
        {
            type: 'pcb_trace',
            pcb_trace_id: 'trace_1',
            route: [
                { route_type: 'wire', x: 5, y: 16, width: 0.2, layer: 'top' },
                { route_type: 'wire', x: 25, y: 4, width: 0.2, layer: 'top' }
            ]
        },
        {
            type: 'pcb_copper_pour',
            pcb_copper_pour_id: 'pour_1',
            shape: 'polygon',
            layer: 'top',
            points: [
                { x: 20, y: 15 },
                { x: 28, y: 15 },
                { x: 28, y: 18 }
            ]
        },
        {
            type: 'pcb_via',
            pcb_via_id: 'via_1',
            x: 25,
            y: 4,
            outer_diameter: 1,
            hole_diameter: 0.5,
            layers: ['top', 'bottom']
        },
        {
            type: 'pcb_silkscreen_text',
            pcb_silkscreen_text_id: 'text_1',
            pcb_component_id: 'c1',
            text: 'UP',
            anchor_position: { x: 12, y: 18 },
            anchor_alignment: 'top_left',
            ccw_rotation: 90,
            font_size: 1,
            layer: 'top'
        }
    ]
}

/**
 * Returns the opening tag of one drawn primitive.
 * @param {string} markup SVG markup.
 * @param {string} id Primitive id.
 * @returns {string} Tag markup.
 */
function tag(markup, id) {
    return (
        markup.match(
            new RegExp('<[a-z]+ [^>]*data-pcb-primitive-id="' + id + '[^>]*>')
        )?.[0] || ''
    )
}

test('a board that counts y up is drawn with its upper edge at the top', () => {
    const markup = CircuitJsonPcbSvgRenderer.render(createBoard())

    assert.match(markup, /viewBox="-1\.8 -1\.8 33\.6 23\.6"/)
    assert.match(markup, /<svg [^>]*data-pcb-y-sum="20"/)
    assert.match(tag(markup, 'pad_1'), /y="3\.5"/)
    assert.match(tag(markup, 'pad_1'), /rotate\(-30 5 4\)/)
    assert.match(tag(markup, 'trace_1'), /y1="4" x2="25" y2="16"/)
    assert.match(tag(markup, 'pour_1'), /points="20,5 28,5 28,2"/)
    assert.match(markup, /class="pcb-via__hole[^>]*cx="25" cy="16"/)
    assert.match(markup, /data-component-key="U1"[^>]*x="5" y="4"/)
})

test('texts of a board that counts y up stay readable and turn counter-clockwise', () => {
    const text = tag(CircuitJsonPcbSvgRenderer.render(createBoard()), 'text_1')

    assert.match(text, /x="12" y="2"/)
    assert.match(
        text,
        /text-anchor="start" dominant-baseline="text-before-edge"/
    )
    assert.match(text, /rotate\(-90 12 2\)/)
    assert.doesNotMatch(text, /scale/)
})

test('rows of the KiCad and Altium tools are drawn as they count', () => {
    // On the top, KiCad counts angles counter-clockwise and Altium clockwise.
    for (const [software, turn] of [
        ['KiCad', /rotate\(-30 5 16\)/],
        ['Altium Designer', /rotate\(30 5 16\)/]
    ]) {
        const rows = createBoard(software)
        const document = {
            schema: 'ecad-toolkit.document.v1',
            model: rows,
            source: { format: 'circuitjson' }
        }
        const drawings = [
            CircuitJsonPcbSvgRenderer.render(rows),
            CircuitJsonPcbSvgRenderer.render(document),
            CircuitJsonPcbSvgRenderer.render(
                CircuitJsonDocumentContext.prepare(rows)
            ),
            PcbSvgRenderer.render(rows)
        ]
        for (const markup of drawings) {
            assert.doesNotMatch(markup, /data-pcb-y-sum/)
            assert.match(tag(markup, 'pad_1'), turn)
            assert.match(tag(markup, 'trace_1'), /y1="16" x2="25" y2="4"/)
        }
    }
})

test('the source format of a document names the direction of y as well', () => {
    for (const [format, isTurned] of [
        ['kicad', false],
        ['altium', false],
        ['gerber', true],
        ['circuitjson', true]
    ]) {
        const markup = PcbSvgRenderer.render(
            CircuitJsonDocumentContext.prepare({
                schema: 'ecad-toolkit.document.v1',
                model: createBoard(),
                source: { format }
            })
        )
        assert.equal(/data-pcb-y-sum="20"/.test(markup), isTurned, format)
    }
})

test('primitives and hit tests of a board that counts y up stay in board coordinates', () => {
    const rows = createBoard()
    const model = PcbInteractionPrimitiveModel.build(rows)
    CircuitJsonPcbSvgRenderer.render(rows)

    const pad = model.primitives.find((row) => row.id === 'pad_1')
    assert.equal(pad.y, 16)
    assert.equal(pad.rotation, 30)
    assert.equal(
        PcbInteractionPrimitiveModel.hitTest(rows, { x: 5, y: 16 })[0]
            .componentKey,
        'U1'
    )
})
