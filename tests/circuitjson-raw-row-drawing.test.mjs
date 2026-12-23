import assert from 'node:assert/strict'
import test from 'node:test'

import {
    CircuitJsonPcbPrimitiveBuilder,
    CircuitJsonPcbSvgRenderer
} from '../src/extensions.mjs'
import { CircuitJsonElementValidator } from '../src/core/CircuitJsonElementValidator.mjs'
import { CircuitJsonLegacyNormalizer } from '../src/core/context/CircuitJsonLegacyNormalizer.mjs'

/**
 * Creates one angular pad of an invented board.
 * @param {Record<string, any>} [fields] Replaced fields.
 * @returns {Record<string, any>} Pad row.
 */
function pad(fields = {}) {
    return {
        type: 'pcb_smtpad',
        pcb_smtpad_id: 'pad_1',
        shape: 'rect',
        x: 1,
        y: 2,
        width: 1.5,
        height: 0.5,
        layer: 'top',
        ...fields
    }
}

/**
 * Creates an invented board with one pad.
 * @param {Record<string, any>} [fields] Replaced pad fields.
 * @returns {Record<string, any>[]} Board rows.
 */
function board(fields) {
    return [
        {
            type: 'pcb_board',
            pcb_board_id: 'board_1',
            center: { x: 0, y: 0 },
            width: 20,
            height: 10,
            thickness: 1.6,
            num_layers: 2,
            material: 'fr4'
        },
        pad(fields)
    ]
}

test('a drawing of raw rows reads every row for one index only', () => {
    let reads = 0
    const row = new Proxy(pad(), {
        ownKeys(target) {
            reads += 1
            return Reflect.ownKeys(target)
        }
    })
    const rows = [board()[0], row]

    CircuitJsonPcbPrimitiveBuilder.buildInteraction(rows)
    const readsOfOneIndex = reads
    reads = 0
    CircuitJsonPcbPrimitiveBuilder.build(rows)

    assert.ok(readsOfOneIndex > 0)
    assert.equal(reads, readsOfOneIndex)
})

test('both ways to build a complete model agree', () => {
    const rows = board()

    assert.deepEqual(
        CircuitJsonPcbPrimitiveBuilder.build(rows),
        CircuitJsonPcbPrimitiveBuilder.buildComplete(
            rows,
            CircuitJsonPcbPrimitiveBuilder.buildInteraction(rows)
        )
    )
})

test('normalized rows keep their identity, accessors, and own prototype key', () => {
    const canonical = [pad()]
    assert.equal(CircuitJsonLegacyNormalizer.normalize(canonical), canonical)

    const accessor = pad({ shape: 'rounded_rect' })
    Object.defineProperty(accessor, 'secret', {
        enumerable: true,
        get: () => assert.fail('accessor was run')
    })
    assert.equal(CircuitJsonLegacyNormalizer.normalize([accessor])[0], accessor)

    const legacy = pad({ shape: 'rounded_rect' })
    Object.defineProperty(legacy, '__proto__', {
        configurable: true,
        enumerable: true,
        value: { polluted: true },
        writable: true
    })
    const [normalized] = CircuitJsonLegacyNormalizer.normalize([legacy])
    assert.equal(normalized.shape, 'rect')
    assert.equal(normalized.legacy_shape, 'rounded_rect')
    assert.equal(legacy.shape, 'rounded_rect')
    assert.equal(Object.getPrototypeOf(normalized), Object.prototype)
    assert.equal(normalized.polluted, undefined)
    assert.ok(Object.hasOwn(normalized, '__proto__'))
})

test('pads are checked against the variant of their shape', () => {
    const accepts = (row) =>
        CircuitJsonElementValidator.validateElement(row).length === 0

    assert.equal(accepts(pad()), true)
    assert.equal(accepts(pad({ shape: 'circle', radius: 1 })), true)
    assert.equal(accepts(pad({ shape: 'circle' })), false)
    assert.equal(accepts(pad({ shape: 'unknown' })), false)
    assert.equal(accepts(pad({ width: 'wide' })), false)

    const inherited = Object.create({ shape: 'rect' })
    const { shape, ...fields } = pad()
    Object.assign(inherited, fields)
    assert.equal(shape, 'rect')
    assert.equal(accepts(inherited), false)
})

test('drawn numbers have six decimals at most', () => {
    const drawnX = (x) => {
        const svg = CircuitJsonPcbSvgRenderer.render(board({ x, width: 2 }), {
            side: 'top'
        })
        return svg.match(/<rect class="pcb-pad[^>]* x="([^"]*)"/u)[1]
    }

    assert.equal(drawnX(3), '2')
    assert.equal(drawnX(1), '0')
    assert.equal(drawnX(1.123456), '0.123456')
    assert.equal(drawnX(1.1234567), '0.123457')
    assert.equal(drawnX(0.7 + 0.1 + 0.2), '0')
    assert.equal(drawnX(-1.5), '-2.5')
})

test('empty primitive attributes are left out', () => {
    const drawnPad = (fields) =>
        CircuitJsonPcbSvgRenderer.render(board(fields), {
            side: 'top'
        }).match(/<rect class="pcb-pad[^>]*>/u)[0]

    assert.match(
        drawnPad(),
        /data-pcb-primitive-id="pad_1" data-layer="top" data-pcb-component-side="top" data-primitive-kind="pad"/u
    )
    assert.match(
        drawnPad({ is_covered_with_solder_mask: false }),
        /data-pcb-component-side="top"[^>]* data-primitive-kind="pad"/u
    )
    assert.doesNotMatch(drawnPad(), /data-net=|="\s*"/u)
})
