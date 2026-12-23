import assert from 'node:assert/strict'
import test from 'node:test'
import {
    CircuitJsonDocument,
    CircuitJsonDocumentContext,
    Parser,
    PcbInteractionIndex
} from '../src/index.mjs'
import {
    CircuitJsonPcbHolePrimitiveModel,
    CircuitJsonPcbSvgRenderer
} from '../src/extensions.mjs'

const PLACE = { x: 20, y: 6 }
// An L, so that a turn and a mirrored drawing both show.
const OUTLINE = [
    [-1, -1],
    [3, -1],
    [3, 0],
    [1, 0],
    [1, 2],
    [-1, 2]
]

/**
 * Builds points of the invented pad.
 * @param {(x: number, y: number) => number[]} [place] Moves one point.
 * @returns {{ x: number, y: number }[]}
 */
function outline(place = (x, y) => [x, y]) {
    return OUTLINE.map(([x, y]) => {
        const [movedX, movedY] = place(x, y)
        return { x: movedX, y: movedY }
    })
}

/**
 * Builds an invented board with one drilled pad far from the origin.
 * @param {string} software Program that the rows name.
 * @param {object} fields Fields of the drilled pad.
 * @returns {object[]}
 */
function board(software, fields) {
    return [
        {
            type: 'source_project_metadata',
            name: 'invented',
            software_used_string: software
        },
        {
            type: 'pcb_board',
            pcb_board_id: 'board',
            center: { x: 15, y: 10 },
            width: 30,
            height: 20,
            thickness: 1.6,
            num_layers: 2,
            material: 'fr4'
        },
        {
            type: 'pcb_plated_hole',
            pcb_plated_hole_id: 'pad',
            shape: 'hole_with_polygon_pad',
            hole_shape: 'circle',
            hole_diameter: 0.8,
            ...PLACE,
            layers: ['top', 'bottom'],
            ...fields
        }
    ]
}

/**
 * Reads the drawn copper of the pad.
 * @param {object | object[]} model Board model.
 * @returns {number[][]}
 */
function drawnPoints(model) {
    return CircuitJsonPcbSvgRenderer.render(model)
        .match(/pcb-via--polygon" points="([^"]*)"/u)[1]
        .split(' ')
        .map((point) => point.split(',').map(Number))
}

const onBoard = (x, y) => [PLACE.x + x, PLACE.y + y]
const upwards = ([x, y]) => [x, 20 - y]

test('outlines of drilled pads count from the pad as CircuitJSON states', () => {
    const model = board('tscircuit', { pad_outline: outline() })
    assert.deepEqual(
        drawnPoints(model),
        OUTLINE.map(([x, y]) => upwards(onBoard(x, y)))
    )
    assert.deepEqual(
        drawnPoints(CircuitJsonDocumentContext.prepare(model)),
        drawnPoints(model)
    )
})

test('the angle of a drilled pad turns its outline and its hole', () => {
    const geometry = CircuitJsonPcbHolePrimitiveModel.build(
        {
            type: 'pcb_plated_hole',
            shape: 'hole_with_polygon_pad',
            hole_shape: 'pill',
            hole_width: 1.4,
            hole_height: 0.6,
            hole_offset_x: 0.5,
            ...PLACE,
            ccw_rotation: 90,
            pad_outline: outline()
        },
        PLACE
    )
    const rounded = (value) => Number(value.toFixed(9)) + 0
    assert.deepEqual(
        geometry.points.map(({ x, y }) => [rounded(x), rounded(y)]),
        OUTLINE.map(([x, y]) => onBoard(-y, x))
    )
    assert.equal(geometry.holeRotation, 90)
    assert.deepEqual(
        [geometry.holeX, geometry.holeY].map(rounded),
        onBoard(0, 0.5)
    )
})

test('boards that our toolkits wrote with board points stay in place', async () => {
    const expected = OUTLINE.map(([x, y]) => onBoard(x, y))
    const stated = { pad_outline: outline(onBoard) }
    for (const software of ['kicad', 'KiCad', 'Altium Designer']) {
        const model = board(software, stated)
        const before = structuredClone(model)
        assert.deepEqual(drawnPoints(model), expected)
        assert.deepEqual(
            drawnPoints(CircuitJsonDocumentContext.prepare(model)),
            expected
        )
        const parsed = await Parser.parse({
            fileName: 'invented.circuit.json',
            data: JSON.stringify(model)
        })
        assert.deepEqual(drawnPoints(parsed), expected)
        assert.deepEqual(model, before)
    }
})

test('a rewritten outline states its origin and is not moved again', () => {
    const model = board('kicad', { pad_outline: outline(onBoard) })
    const once = CircuitJsonDocument.normalizeModel(model)
    const pad = once.find((row) => row.type === 'pcb_plated_hole')
    assert.deepEqual(pad.pad_outline, outline())
    assert.equal(pad.pad_outline_origin, 'position')
    assert.equal(CircuitJsonDocument.normalizeModel(once), once)
    assert.deepEqual(
        drawnPoints(once),
        OUTLINE.map(([x, y]) => onBoard(x, y))
    )
    CircuitJsonDocument.assertModel(once)
})

test('only the source decides, not where the points lie', () => {
    // Points that hold the place of the pad either way.
    const near = { x: 0.2, y: 0.1, pad_outline: outline() }
    const pad = (software) =>
        CircuitJsonDocument.normalizeModel(board(software, near)).at(-1)
    assert.deepEqual(pad('tscircuit').pad_outline, near.pad_outline)
    assert.deepEqual(pad('').pad_outline, near.pad_outline)
    assert.deepEqual(pad('kicad').pad_outline[0], { x: -1.2, y: -1.1 })
})

test('the slot of an earlier board keeps its angle, its outline does not turn', () => {
    const model = board('kicad', {
        hole_shape: 'rotated_pill',
        hole_width: 1.4,
        hole_height: 0.6,
        ccw_rotation: 90,
        hole_offset_x: 0.5,
        pad_outline: outline(onBoard)
    })
    assert.deepEqual(
        drawnPoints(model),
        OUTLINE.map(([x, y]) => onBoard(x, y))
    )
    const hole = CircuitJsonPcbSvgRenderer.render(model).match(
        /<rect class="pcb-via__hole[^>]*>/u
    )[0]
    assert.match(hole, /transform="rotate\(-90 20\.5 6\)"/u)
})

test('clicks meet the copper of a drilled pad and not the board origin', () => {
    const index = PcbInteractionIndex.create(
        board('tscircuit', { pad_outline: outline() })
    )
    const hits = (point) =>
        index.hitTest(point, { tolerance: 0 }).map((hit) => hit.id ?? hit)
    assert.ok(hits({ x: 22.5, y: 5.5 }).length > 0)
    assert.equal(hits({ x: 2.5, y: -0.5 }).length, 0)
})

test('an outline can be stated without the angle of its pad', () => {
    const row = board('tscircuit', {
        ccw_rotation: 90,
        hole_offset_x: 0.5,
        pad_outline: outline()
    }).at(-1)
    const unturned = CircuitJsonPcbHolePrimitiveModel.withUnturnedOutline(row)
    assert.equal(unturned.ccw_rotation, undefined)
    assert.equal(unturned.hole_ccw_rotation, 90)
    assert.equal(unturned.hole_offset_y, 0.5)
    assert.deepEqual(
        unturned.pad_outline,
        outline((x, y) => [0 - y, x])
    )
    assert.equal(
        CircuitJsonPcbHolePrimitiveModel.withUnturnedOutline(unturned),
        unturned
    )
    assert.deepEqual(
        CircuitJsonPcbHolePrimitiveModel.outlineFields(outline(onBoard), PLACE),
        { pad_outline: outline(), pad_outline_origin: 'position' }
    )
})
