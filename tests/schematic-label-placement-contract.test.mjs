import assert from 'node:assert/strict'
import test from 'node:test'

import { SchematicSvgRenderer } from '../src/ui/SchematicSvgRenderer.mjs'
import {
    component,
    elements,
    line,
    port,
    text,
    visibleArea
} from './helpers/schematic-drawing.mjs'

/**
 * Renders one port with its component and returns its drawn parts.
 * @param {Record<string, unknown>} fields Drawn port fields.
 * @param {Record<string, unknown>} [source] Source port fields.
 * @param {Record<string, unknown>} [owner] Component fields.
 * @returns {{ label: Record<string, string> | undefined, pin: Record<string, string> | undefined }} Drawn parts.
 */
function drawnPort(fields, source = {}, owner = {}) {
    const svg = SchematicSvgRenderer.render([
        ...component('U1', owner),
        ...port('IO', 'U1', fields, source)
    ])
    return {
        label: elements(svg, 'schematic-port__label')[0],
        pin: elements(svg, 'schematic-port__pin')[0]
    }
}

/**
 * Reads the numeric position of one drawn element.
 * @param {Record<string, string>} element Drawn element.
 * @returns {{ x: number, y: number }} Position.
 */
function position(element) {
    return { x: Number(element.x), y: Number(element.y) }
}

test('a component that draws itself does not get its name twice', () => {
    const labels = (...rows) =>
        elements(
            SchematicSvgRenderer.render(rows.flat()),
            'schematic-component__label'
        ).map((label) => label.text)
    const owned = { schematic_component_id: 'drawn_U1' }

    assert.deepEqual(labels(component('U1')), ['U1'])
    assert.deepEqual(labels(component('U1'), text('OTHER', {})), ['U1'])
    assert.deepEqual(
        labels(component('U1'), port('A', 'U1', { center: { x: -2, y: 0 } })),
        ['U1']
    )
    // Own texts present the name, own graphics leave it out on purpose.
    assert.deepEqual(labels(component('U1'), text('U1A', owned)), [])
    assert.deepEqual(labels(component('U1'), line('1', owned)), [])
    // An explicit statement always wins.
    assert.deepEqual(
        labels(component('U1', { show_label: true }), line('1', owned)),
        ['U1']
    )
    assert.deepEqual(labels(component('U1', { show_label: false })), [])
})

test('a component with its own graphics gets no stand-in box', () => {
    const boxes = (fields, ...rows) =>
        elements(
            SchematicSvgRenderer.render([...component('U1', fields), ...rows]),
            'schematic-component__body'
        ).length
    const owned = { schematic_component_id: 'drawn_U1' }

    assert.equal(boxes({}), 1)
    assert.equal(boxes({}, text('U1', owned)), 1)
    assert.equal(boxes({}, line('1', owned)), 0)
    assert.equal(boxes({ is_box_with_pins: true }, line('1', owned)), 1)
})

test('port names read inside the symbol on every side', () => {
    const left = drawnPort({
        center: { x: -2, y: -1 },
        side_of_component: 'left'
    }).label
    assert.equal(position(left).x > -2 && position(left).y === 1, true)
    assert.equal(left['text-anchor'], undefined)

    const right = drawnPort({
        center: { x: 2, y: -1 },
        side_of_component: 'right'
    }).label
    assert.equal(position(right).x < 2 && position(right).y === 1, true)
    assert.equal(right['text-anchor'], 'end')

    const top = drawnPort({
        center: { x: 1, y: 2 },
        side_of_component: 'top'
    }).label
    assert.equal(position(top).y > -2 && position(top).x === 1, true)
    assert.equal(top['text-anchor'], 'end')
    assert.equal(top.transform, `rotate(-90 1 ${top.y})`)

    const bottom = drawnPort({
        center: { x: 1, y: -2 },
        side_of_component: 'bottom'
    }).label
    assert.equal(position(bottom).y < 2 && position(bottom).x === 1, true)
    assert.equal(bottom['text-anchor'], undefined)
    assert.equal(bottom.transform, `rotate(-90 1 ${bottom.y})`)
})

test('the symbol box decides the reading side for both y directions', () => {
    const label = drawnPort({
        center: { x: 0, y: 2 },
        side_of_component: 'top'
    }).label

    assert.equal(position(label).y < 2, true)
})

test('facing directions place names of ports without a stated side', () => {
    const label = drawnPort(
        { center: { x: 2, y: 0 }, facing_direction: 'right' },
        {},
        { size: { width: 0, height: 0 } }
    ).label

    assert.equal(position(label).x < 2, true)
    assert.equal(label['text-anchor'], 'end')
})

test('bare pin numbers stand beside the pin instead of inside the symbol', () => {
    const { label } = drawnPort(
        {
            center: { x: -2, y: 0 },
            side_of_component: 'left',
            pin_number: 7
        },
        { name: '7' }
    )

    assert.equal(label.text, '7')
    assert.equal(position(label).x < -2, true)
    assert.equal(position(label).y < 0, true)
    assert.equal(label['text-anchor'], 'end')
})

test('display_pin_label states or hides the label of a port', () => {
    const fields = { center: { x: -2, y: 0 }, side_of_component: 'left' }

    assert.equal(drawnPort(fields, { name: 'RESET' }).label.text, 'RESET')
    assert.equal(
        drawnPort({ ...fields, display_pin_label: 'RST' }, { name: 'RESET' })
            .label.text,
        'RST'
    )
    assert.equal(
        drawnPort({ ...fields, display_pin_label: '' }, { name: 'RESET' })
            .label,
        undefined
    )
})

test('a pin of stated length reaches its generated box', () => {
    const fields = {
        center: { x: -3, y: -1 },
        side_of_component: 'left',
        distance_from_component_edge: 1
    }
    const { label, pin } = drawnPort(fields)

    assert.deepEqual([pin.x1, pin.y1, pin.x2, pin.y2], ['-3', '1', '-2', '1'])
    assert.equal(position(label).x > -2, true)
    assert.equal(
        drawnPort({ ...fields, distance_from_component_edge: 0 }).pin,
        undefined
    )

    // A component that brings its own graphics brings its own pins, too.
    const svg = SchematicSvgRenderer.render([
        ...component('U1'),
        ...port('IO', 'U1', fields),
        line('pin', { schematic_component_id: 'drawn_U1' })
    ])
    assert.equal(elements(svg, 'schematic-port__pin').length, 0)
})

test('the lines of one schematic text keep apart', () => {
    const lines = (anchor) =>
        [
            ...SchematicSvgRenderer.render([
                text('NOTE', {
                    text: 'first\r\n\nthird',
                    font_size: 10,
                    position: { x: 5, y: -100 },
                    anchor
                })
            ]).matchAll(/<tspan x="([^"]*)" y="([^"]*)">([^<]*)<\/tspan>/gu)
        ].map(([, x, y, content]) => [Number(x), Number(y), content])

    assert.deepEqual(lines('top_left'), [
        [5, 100, 'first'],
        [5, 124, 'third']
    ])
    assert.deepEqual(lines('center'), [
        [5, 88, 'first'],
        [5, 112, 'third']
    ])
    assert.deepEqual(lines('bottom_left'), [
        [5, 76, 'first'],
        [5, 100, 'third']
    ])
})

test('group names sit on the outline and leave the content readable', () => {
    const group = (fields) =>
        SchematicSvgRenderer.render([
            {
                type: 'schematic_group',
                schematic_group_id: 'group_1',
                center: { x: 0, y: 0 },
                width: 20,
                height: 10,
                ...fields
            }
        ])
    const outlined = group({ name: 'SUPPLY' })
    const [label] = elements(outlined, 'schematic-group__label')

    assert.equal(label.text, 'SUPPLY')
    assert.equal(position(label).x, -10)
    assert.equal(position(label).y < -5, true)
    assert.equal(visibleArea(outlined).minY < position(label).y - 1, true)

    const [boxed] = elements(
        group({ name: 'SUPPLY', show_as_schematic_box: true }),
        'schematic-group__label'
    )
    assert.deepEqual(position(boxed), { x: 0, y: 0 })
    assert.equal(elements(group({}), 'schematic-group__label').length, 0)
})

test('debug labels stay beside the geometry they name', () => {
    const label = (fields) => {
        const svg = SchematicSvgRenderer.render([
            text('A', { font_size: 10 }),
            {
                type: 'schematic_debug_object',
                schematic_debug_object_id: 'debug_1',
                label: 'NOTE',
                ...fields
            }
        ])
        const [, x, y, anchor, baseline] =
            /<text x="([^"]*)" y="([^"]*)" text-anchor="([^"]*)" dominant-baseline="([^"]*)">NOTE/u.exec(
                svg
            )
        const area = visibleArea(svg)
        const point = { x: Number(x), y: Number(y) }
        assert.equal(anchor + ' ' + baseline, 'start text-after-edge')
        assert.equal(area.minY < point.y - 5, true)
        assert.equal(area.maxX > point.x + 15, true)
        return point
    }

    const outlined = label({
        shape: 'rect',
        center: { x: 50, y: 0 },
        size: { width: 40, height: 20 }
    })
    assert.equal(outlined.x, 30)
    assert.equal(outlined.y < -10, true)

    for (const point of [
        label({ shape: 'point', center: { x: 50, y: 0 } }),
        label({ shape: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }),
        label({ shape: 'line', start: { x: 50, y: -9 }, end: { x: 50, y: 9 } })
    ]) {
        assert.equal(point.x > 50, true)
        assert.equal(point.y < 0, true)
    }
})

test('probe names stay clear of the trace through their probe', () => {
    const svg = SchematicSvgRenderer.render([
        text('A', { font_size: 10 }),
        {
            type: 'schematic_trace',
            schematic_trace_id: 'trace_1',
            edges: [{ from: { x: -50, y: 0 }, to: { x: 50, y: 0 } }],
            junctions: []
        },
        {
            type: 'schematic_voltage_probe',
            schematic_voltage_probe_id: 'probe_1',
            schematic_trace_id: 'trace_1',
            position: { x: 0, y: 0 },
            name: 'TP1'
        }
    ])
    const label =
        /<text x="([^"]*)" y="([^"]*)" dominant-baseline="([^"]*)">TP1/u
            .exec(svg)
            .slice(1)

    assert.equal(Number(label[0]) > 0, true)
    assert.equal(Number(label[1]) < 0, true)
    assert.equal(label[2], 'text-after-edge')
})
