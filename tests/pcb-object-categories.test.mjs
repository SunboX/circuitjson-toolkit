import assert from 'node:assert/strict'
import test from 'node:test'
import { PcbBoundsSelectionModel } from '../src/extensions.mjs'
import { PcbInteractionIndex } from '../src/interaction.mjs'
import { CircuitJsonPcbSvgRenderer } from '../src/ui/CircuitJsonPcbSvgRenderer.mjs'
import { FakeCategoryBoard } from './helpers/FakeCategoryBoard.mjs'

/** Every category that an object of the made-up board belongs to. */
const CATEGORIES = [
    ...new Set(
        FakeCategoryBoard.objects().flatMap(({ categories }) => categories)
    )
]

/**
 * Reads the start tags of a drawing that hold an attribute.
 * @param {string} markup SVG markup.
 * @param {string} text Text within the tag.
 * @returns {string[]}
 */
const tags = (markup, text) =>
    [...markup.matchAll(/<[a-z]+ [^>]*>/gu)]
        .map(([tag]) => tag)
        .filter((tag) => tag.includes(text))

/**
 * Reads the categories that a shape names.
 * @param {string} tag Start tag.
 * @returns {string[] | null} Categories, or `null` for a shape without them.
 */
const named = (tag) =>
    / data-pcb-objects="([^"]*)"/u.exec(tag)?.[1].split(' ') ?? null

/**
 * Tells whether rows that a selection returns hold an object.
 * @param {{ source?: object, elementId?: string }[]} rows Hits or candidates.
 * @param {{ id: string, row: object }} object Object of the made-up board.
 * @returns {boolean}
 */
const holds = (rows, { id, row }) =>
    rows.some(({ elementId, source }) =>
        [elementId, source?.[row.type + '_id']].includes(id)
    )

test('every shape of a drawing names the categories that it belongs to', () => {
    const markup = CircuitJsonPcbSvgRenderer.render(FakeCategoryBoard.rows())

    for (const { name, id, row, categories } of FakeCategoryBoard.objects()) {
        const shapes = tags(markup, `data-pcb-primitive-id="${id}`)
        assert.ok(shapes.length, name)
        for (const shape of shapes) {
            if (shape.includes('class="pcb-via-group"')) {
                const [, ring, hole] = markup
                    .slice(markup.indexOf(shape))
                    .match(/<g [^>]*>(<[^>]*>)<\/[a-z]+>(<[^>]*>)/u)
                // A pad fades with its hole, or copper would shine through.
                const isVia = categories.join() === 'vias'
                assert.deepEqual(named(shape), isVia ? null : categories, name)
                assert.deepEqual(named(ring), isVia ? categories : null, name)
                // The hole of a pad has a category of its own on top of that.
                assert.deepEqual(
                    named(hole),
                    categories.includes('holes') ? null : ['holes'],
                    name
                )
                continue
            }
            // The class of a plain pad or track tells the same.
            const isPlain =
                ['pcb_smtpad', 'pcb_trace'].includes(row.type) &&
                !row.pcb_component_id &&
                !row.source_type
            assert.deepEqual(named(shape), isPlain ? null : categories, name)
        }
    }
})

test('the labels of parts and the markers of their faults follow the part', () => {
    const markup = CircuitJsonPcbSvgRenderer.render([
        ...FakeCategoryBoard.rows(),
        {
            type: 'pcb_placement_error',
            pcb_placement_error_id: 'fault',
            pcb_component_id: 'part_bottom',
            message: 'Placed on the edge'
        }
    ])

    assert.deepEqual(tags(markup, 'pcb-reference').map(named), [
        ['components-top', 'footprint-text'],
        ['components-bottom', 'footprint-text']
    ])
    assert.deepEqual(tags(markup, 'pcb-diagnostic-marker').map(named), [
        ['components-bottom']
    ])
})

test('a hidden category leaves all areas, and nothing else does', () => {
    const rows = FakeCategoryBoard.rows()

    for (const object of FakeCategoryBoard.objects()) {
        const select = (hiddenObjects) =>
            PcbBoundsSelectionModel.resolve(rows, object.bounds, {
                hiddenObjects
            }).candidates
        assert.ok(holds(select([]), object), object.name)
        for (const category of CATEGORIES) {
            assert.equal(
                holds(select([category]), object),
                !object.categories.includes(category),
                object.name + ' without ' + category
            )
        }
    }
})

test('a hidden category cannot be clicked, all others still can', () => {
    const index = PcbInteractionIndex.create(FakeCategoryBoard.rows())
    const clickable = []

    for (const object of FakeCategoryBoard.objects()) {
        const { center, name, categories } = object
        const hits = (hiddenObjects) => index.hitTest(center, { hiddenObjects })
        // Clicks ignore letters and most drawings without copper.
        if (!holds(hits([]), object)) continue
        clickable.push(name)
        for (const category of CATEGORIES) {
            assert.equal(
                holds(hits([category]), object),
                !categories.includes(category),
                name + ' without ' + category
            )
        }
    }
    for (const name of [
        'pad of a part on the bottom',
        'ring of a via',
        'drilled pad',
        'plated hole without copper around it',
        'pad that is stated as an area',
        'line on the silkscreen',
        'courtyard',
        'keepout of a part'
    ]) {
        assert.ok(clickable.includes(name), name)
    }
})

test('courtyards and keepouts disappear with their part and do not select it', () => {
    const object = FakeCategoryBoard.objects().find(
        ({ name }) => name === 'courtyard'
    )
    const { candidates } = PcbBoundsSelectionModel.resolve(
        FakeCategoryBoard.rows(),
        object.bounds
    )

    assert.deepEqual(
        candidates
            .filter(({ kind }) => kind === 'courtyard')
            .map(({ componentKey }) => componentKey),
        ['']
    )
})
