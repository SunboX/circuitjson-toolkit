import { CircuitJsonRowAxis } from './context/CircuitJsonRowAxis.mjs'
import { CircuitJsonUnits } from './CircuitJsonUnits.mjs'

const ORIGIN = 'position'

/**
 * Reads and writes the `pad_outline` of drilled pads. CircuitJSON counts its
 * points from the `x` and `y` of the row, and the `ccw_rotation` of the row
 * turns the copper together with the hole.
 *
 * Boards that the toolkits for KiCad and Altium Designer wrote before stated
 * points of the board instead, in the same field. They name their source, and
 * their rows do not state where the points count from. Rows written since then
 * state it with `pad_outline_origin`.
 */
export class CircuitJsonPcbPadOutline {
    /**
     * Brings outlines that count from the board into the form of CircuitJSON.
     * @param {object[]} rows CircuitJSON rows.
     * @param {{ format?: unknown, owned?: boolean }} [options] Source format of the document, if known, and whether rows may be changed in place.
     * @returns {object[]} The same list, or a copy if rows had to be replaced.
     */
    static canonicalRows(rows, options = {}) {
        if (!Array.isArray(rows)) return rows
        const places = []
        for (let index = 0; index < rows.length; index += 1) {
            const row = CircuitJsonRowAxis.ownData(rows, index)
            if (CircuitJsonPcbPadOutline.#hasUnstatedOrigin(row)) {
                places.push(index)
            }
        }
        if (
            !places.length ||
            CircuitJsonRowAxis.resolve(rows, options.format) !== 'down'
        ) {
            return rows
        }

        const result = options.owned === true ? rows : [...rows]
        for (const index of places) {
            result[index] = CircuitJsonPcbPadOutline.#fromBoard(result[index])
        }
        return result
    }

    /**
     * Builds the fields that state an outline.
     * @param {{ x: number, y: number }[]} points Outline on the board.
     * @param {{ x: number, y: number }} position The `x` and `y` of the row.
     * @returns {{ pad_outline: { x: number, y: number }[], pad_outline_origin: string }}
     */
    static fields(points, position) {
        return {
            pad_outline: points.map((point) => ({
                x: CircuitJsonPcbPadOutline.#round(point.x - position.x),
                y: CircuitJsonPcbPadOutline.#round(point.y - position.y)
            })),
            pad_outline_origin: ORIGIN
        }
    }

    /**
     * Resolves the outline as it lies on the board.
     * @param {object | null | undefined} row Drilled pad row.
     * @param {{ x: number, y: number }} position Place of the row.
     * @returns {{ x: number, y: number }[]} Points of the board.
     */
    static boardPoints(row, position) {
        const angle = CircuitJsonPcbPadOutline.#angle(row)
        return CircuitJsonPcbPadOutline.#points(row).map((point) => {
            const turned = CircuitJsonPcbPadOutline.#turned(point, angle)
            return { x: position.x + turned.x, y: position.y + turned.y }
        })
    }

    /**
     * Resolves how far the hole lies beside the place of its row.
     * @param {object | null | undefined} row Drilled row.
     * @returns {{ x: number, y: number }} Distance on the board.
     */
    static holeOffset(row) {
        const offset = {
            x: CircuitJsonUnits.length(row?.hole_offset_x, 0),
            y: CircuitJsonUnits.length(row?.hole_offset_y, 0)
        }
        // Only pads with an outline turn as a whole. The other shapes state
        // the angles of copper and hole on their own.
        return Array.isArray(row?.pad_outline)
            ? CircuitJsonPcbPadOutline.#turned(
                  offset,
                  CircuitJsonPcbPadOutline.#angle(row)
              )
            : offset
    }

    /**
     * Returns a drilled pad whose outline already lies as on the board, so that
     * only its hole states an angle. Rows without an outline stay as they are.
     * @param {object} row Drilled pad row.
     * @returns {object} The same row, or a copy with a turned outline.
     */
    static unturned(row) {
        if (!Array.isArray(row?.pad_outline)) return row
        const angle = CircuitJsonPcbPadOutline.#angle(row)
        if (!angle) return row
        const offset = CircuitJsonPcbPadOutline.holeOffset(row)
        const result = {
            ...CircuitJsonPcbPadOutline.#withHoleAngle(row),
            ...CircuitJsonPcbPadOutline.fields(
                CircuitJsonPcbPadOutline.boardPoints(row, { x: 0, y: 0 }),
                { x: 0, y: 0 }
            )
        }
        if (offset.x || offset.y) {
            result.hole_offset_x = CircuitJsonPcbPadOutline.#round(offset.x)
            result.hole_offset_y = CircuitJsonPcbPadOutline.#round(offset.y)
        }
        return result
    }

    /**
     * Tells whether a row has an outline without a stated origin.
     * @param {unknown} row Row candidate.
     * @returns {boolean}
     */
    static #hasUnstatedOrigin(row) {
        return (
            CircuitJsonRowAxis.ownData(row, 'type') === 'pcb_plated_hole' &&
            Array.isArray(CircuitJsonRowAxis.ownData(row, 'pad_outline')) &&
            CircuitJsonRowAxis.ownData(row, 'pad_outline_origin') === undefined
        )
    }

    /**
     * Rewrites a row whose outline counts from the board. The outline already
     * lies as on the board there, and the angle belongs to the hole alone.
     * @param {object} row Drilled pad row.
     * @returns {object}
     */
    static #fromBoard(row) {
        const position = CircuitJsonUnits.optionalPoint(row)
        const points = CircuitJsonPcbPadOutline.#points(row)
        if (!position || points.length !== row.pad_outline.length) return row
        return {
            ...CircuitJsonPcbPadOutline.#withHoleAngle(row),
            ...CircuitJsonPcbPadOutline.fields(points, position)
        }
    }

    /**
     * Returns a copy of a row that states its angle for the hole alone.
     * @param {object} row Drilled pad row.
     * @returns {object}
     */
    static #withHoleAngle(row) {
        const { ccw_rotation: turn, rotation, ...result } = row
        const angle = turn ?? rotation
        if (angle !== undefined && result.hole_ccw_rotation === undefined) {
            result.hole_ccw_rotation = angle
        }
        return result
    }

    /**
     * Reads the points of an outline.
     * @param {object | null | undefined} row Drilled pad row.
     * @returns {{ x: number, y: number }[]}
     */
    static #points(row) {
        return (Array.isArray(row?.pad_outline) ? row.pad_outline : [])
            .map((point) => CircuitJsonUnits.optionalPoint(point))
            .filter(Boolean)
    }

    /**
     * Reads the angle by which a row turns its outline.
     * @param {object | null | undefined} row Drilled pad row.
     * @returns {number} Angle in degrees from `x` towards `y`.
     */
    static #angle(row) {
        return CircuitJsonUnits.angle(row?.ccw_rotation ?? row?.rotation, 0)
    }

    /**
     * Turns a distance from `x` towards `y`.
     * @param {{ x: number, y: number }} point Distance.
     * @param {number} angle Angle in degrees.
     * @returns {{ x: number, y: number }}
     */
    static #turned(point, angle) {
        if (!angle) return point
        const radians = (angle * Math.PI) / 180
        const cosine = Math.cos(radians)
        const sine = Math.sin(radians)
        return {
            x: point.x * cosine - point.y * sine,
            y: point.x * sine + point.y * cosine
        }
    }

    /**
     * Removes the noise of a calculation from a length.
     * @param {number} value Length in millimeters.
     * @returns {number}
     */
    static #round(value) {
        return Number(value.toFixed(9)) + 0
    }
}

Object.freeze(CircuitJsonPcbPadOutline.prototype)
Object.freeze(CircuitJsonPcbPadOutline)
