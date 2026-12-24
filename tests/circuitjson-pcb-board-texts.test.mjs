import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'

/**
 * Draws an invented board with one text that belongs to no part.
 * @param {object} fields Fields of the text row.
 * @param {{ software?: string, side?: 'top' | 'bottom' }} [options] Program that the rows name and visible side.
 * @returns {string} Text element, or an empty string.
 */
function draw(fields, options = {}) {
    const markup = CircuitJsonPcbSvgRenderer.render(
        createBoard(fields, options.software),
        { side: options.side || fields.layer || 'top' }
    )
    return (
        /<text [^>]*data-pcb-primitive-id="note_1".*?<\/text>/su.exec(
            markup
        )?.[0] || ''
    )
}

/**
 * Creates the rows of an invented board with one text.
 * @param {object} fields Fields of the text row.
 * @param {string} [software] Program that the rows name.
 * @returns {object[]} CircuitJSON rows.
 */
function createBoard(fields, software) {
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
            center: { x: 10, y: 10 },
            width: 20,
            height: 20
        },
        {
            type: 'pcb_note_text',
            pcb_note_text_id: 'note_1',
            text: 'NEUTRAL',
            font_size: 1,
            layer: 'top',
            anchor_position: { x: 6, y: 9 },
            anchor_alignment: 'center',
            ...fields
        }
    ]
}

test('texts of the board stand at their anchor', () => {
    const text = draw({}, { software: 'KiCad' })

    assert.match(text, /^<text class="pcb-note"/)
    assert.match(text, / x="6" y="9" font-size="1" text-anchor="middle"/)
    assert.match(text, />NEUTRAL<\/text>$/)
})

test('texts of the board on foreign files stand at their anchor', () => {
    // These files count y up, so the board is turned over.
    const text = draw({ ccw_rotation: 30 })

    assert.match(text, / x="6" y="11" /)
    assert.match(text, / transform="rotate\(-30 6 11\)"/)
})

test('texts of the board turn as their source counts', () => {
    for (const [software, layer, angle] of [
        ['KiCad', 'top', -30],
        ['KiCad', 'bottom', 30],
        ['Altium Designer', 'top', 30],
        ['Altium Designer', 'bottom', 30]
    ]) {
        const text = draw({ layer, ccw_rotation: 30 }, { software })
        const drawn = Number(/rotate\(([-\d.]+) 6 9\)/.exec(text)?.[1])
        assert.equal((drawn - angle) % 360, 0, software + ' ' + layer)
    }
})

test('notes are drawn as what their source layer is', () => {
    for (const [source_layer, layer, kind, drawnLayer] of [
        ['F.SilkS', 'top', 'silkscreen_text', 'top_silkscreen'],
        ['B.Silkscreen', 'bottom', 'silkscreen_text', 'bottom_silkscreen'],
        ['Top Overlay', 'top', 'silkscreen_text', 'top_silkscreen'],
        ['F.Cu', 'top', 'copper-text', 'top'],
        ['B.Cu', 'bottom', 'copper-text', 'bottom'],
        ['Bottom Layer', 'bottom', 'copper-text', 'bottom'],
        ['In2.Cu', 'top', 'copper-text', 'inner2'],
        ['Dwgs.User', 'top', 'note', 'top'],
        ['F.Mask', 'top', 'note', 'top'],
        [undefined, 'top', 'note', 'top']
    ]) {
        const text = draw({ source_layer, layer }, { software: 'KiCad' })
        const name = String(source_layer)
        assert.ok(text.includes(`data-primitive-kind="${kind}"`), name)
        assert.ok(text.includes(`data-layer="${drawnLayer}"`), name)
    }
})

test('hidden texts are not drawn', () => {
    for (const type of ['pcb_note_text', 'pcb_silkscreen_text']) {
        const fields = { type, [type + '_id']: 'note_1' }
        assert.notEqual(draw(fields), '', type)
        assert.equal(draw({ ...fields, is_hidden: true }), '', type)
    }
})

test('the alignment of the source file is kept', () => {
    const text = draw({
        anchor_alignment: 'center',
        source_anchor_alignment: 'top_right'
    })

    assert.match(text, /text-anchor="end" dominant-baseline="text-before-edge"/)
})

test('mirrored notes read backwards on the top', () => {
    assert.match(
        draw({ is_mirrored_from_top_view: true }, { software: 'KiCad' }),
        /transform="translate\(12 0\) scale\(-1 1\)"/
    )
    assert.doesNotMatch(
        draw(
            { is_mirrored_from_top_view: true, layer: 'bottom' },
            { software: 'KiCad' }
        ),
        /transform/
    )
})

test('letters get the height and the width that a row states', () => {
    const size = { font_height: 1.4, font_width: 2.8 }
    const text = draw(
        { ...size, source_anchor_alignment: 'center_left' },
        { software: 'KiCad' }
    )

    // Capital letters take up 0.7 of a font.
    assert.match(text, / font-size="2"/)
    assert.match(text, / dy="0\.637"/)
    assert.match(text, /dominant-baseline="alphabetic"/)
    assert.match(text, /transform="translate\(-6 0\) scale\(2 1\)"/)
    assert.match(
        draw(
            { ...size, layer: 'bottom', is_mirrored_from_top_view: false },
            { software: 'KiCad' }
        ),
        /transform="translate\(18 0\) scale\(-2 1\)"/
    )
})

test('lines of a text stand below each other', () => {
    /**
     * Reads the first step and the following ones.
     * @param {string} alignment Alignment of the text.
     * @returns {number[]} Steps in millimeters.
     */
    const steps = (alignment) =>
        [
            ...draw(
                {
                    text: 'ONE\nTWO\n\nFOUR',
                    source_anchor_alignment: alignment
                },
                { software: 'KiCad' }
            ).matchAll(/ dy="([-\d.]+)"/g)
        ].map((match) => Number(match[1]))

    assert.deepEqual(steps('top_left'), [1.127, 2.254])
    assert.deepEqual(steps('center'), [-1.6905, 1.127, 2.254])
    assert.deepEqual(steps('bottom_left'), [-3.381, 1.127, 2.254])
    assert.match(
        draw({ text: 'A<B\r\nC&D' }),
        />A&lt;B<tspan x="6" dy="1\.127">C&amp;D<\/tspan><\/text>$/
    )
})

test('letters lie on top of the shapes that follow them', () => {
    const [board] = createBoard({})
    const markup = CircuitJsonPcbSvgRenderer.render([
        board,
        ...['top', 'bottom'].flatMap((layer) => [
            {
                type: 'pcb_silkscreen_text',
                pcb_silkscreen_text_id: `text_${layer}`,
                text: 'NEUTRAL',
                font_size: 1,
                layer,
                anchor_position: { x: 6, y: 9 },
                anchor_alignment: 'center'
            },
            ...[9, 12].map((y) => ({
                type: 'pcb_silkscreen_line',
                pcb_silkscreen_line_id: `line_${layer}_${y}`,
                layer,
                x1: 2,
                y1: y,
                x2: 18,
                y2: y,
                stroke_width: 0.5
            }))
        ])
    ])

    for (const group of ['subsurface', 'surface']) {
        const [, copper] = new RegExp(
            `<g class="pcb-copper pcb-copper--${group}">(.*?)</g>`,
            'su'
        ).exec(markup)
        const tags = [...copper.matchAll(/<(text|line|path)\b/gu)].map(
            ([, tag]) => tag
        )

        const firstText = tags.indexOf('text')

        assert.equal(firstText, 2, 'both lines come before the text')
        assert.ok(tags.slice(firstText).every((tag) => tag === 'text'))
    }
})
