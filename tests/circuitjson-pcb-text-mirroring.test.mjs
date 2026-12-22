import assert from 'node:assert/strict'
import test from 'node:test'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'

const TYPES = [
    'pcb_silkscreen_text',
    'pcb_copper_text',
    'pcb_fabrication_note_text'
]

/**
 * Draws one text of an invented board and returns its opening tag.
 * @param {string} type Row type of the text.
 * @param {'top' | 'bottom'} layer Side of the text.
 * @param {object} [fields] Further fields of the row.
 * @returns {string} Tag markup.
 */
function draw(type, layer, fields = {}) {
    const markup = CircuitJsonPcbSvgRenderer.render(
        [
            {
                type: 'pcb_board',
                pcb_board_id: 'board_1',
                center: { x: 10, y: 10 },
                width: 20,
                height: 20
            },
            {
                type,
                [type + '_id']: 'text_1',
                text: 'NEUTRAL',
                font_size: 1,
                layer,
                anchor_position: { x: 6, y: 10 },
                anchor_alignment: 'top_left',
                ...fields
            }
        ],
        { side: layer }
    )
    return markup.match(/<text [^>]*data-pcb-primitive-id="text_1"[^>]*>/)[0]
}

test('a text on the bottom is readable and runs to the west of its left anchor', () => {
    for (const type of TYPES) {
        for (const fields of [{}, { is_mirrored: true }]) {
            const tag = draw(type, 'bottom', fields)
            assert.match(tag, /text-anchor="end"/, type)
            assert.match(tag, /dominant-baseline="text-before-edge"/, type)
            assert.doesNotMatch(tag, /scale/, type)
        }
    }
})

test('a text on the bottom that states not to be mirrored reads backwards', () => {
    for (const type of TYPES) {
        const tag = draw(type, 'bottom', { is_mirrored: false })
        // Mirrored around its anchor, the text runs to the east.
        assert.match(tag, /text-anchor="end"/, type)
        assert.match(tag, /transform="translate\(12 0\) scale\(-1 1\)"/, type)
    }
})

test('a text on the top is mirrored only when its row states it', () => {
    for (const type of TYPES) {
        for (const fields of [{}, { is_mirrored: false }]) {
            const tag = draw(type, 'top', fields)
            assert.match(tag, /text-anchor="start"/, type)
            assert.doesNotMatch(tag, /transform/, type)
        }
        const tag = draw(type, 'top', { is_mirrored: true })
        assert.match(tag, /text-anchor="start"/, type)
        assert.match(tag, /transform="translate\(12 0\) scale\(-1 1\)"/, type)
    }
})

test('a mirrored text is turned after it is mirrored', () => {
    const tag = draw('pcb_silkscreen_text', 'top', {
        is_mirrored: true,
        ccw_rotation: 30
    })
    assert.match(
        tag,
        /transform="rotate\(-30 6 10\) translate\(12 0\) scale\(-1 1\)"/
    )
})

test('a centered text keeps its place on both sides', () => {
    for (const layer of ['top', 'bottom']) {
        const tag = draw('pcb_silkscreen_text', layer, {
            anchor_alignment: 'center'
        })
        assert.match(tag, /text-anchor="middle" dominant-baseline="central"/)
        assert.doesNotMatch(tag, /transform/)
    }
})
