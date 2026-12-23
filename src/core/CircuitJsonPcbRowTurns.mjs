import { CircuitJsonPcbPrimitiveFields } from './CircuitJsonPcbPrimitiveFields.mjs'
import { CircuitJsonRowAxis } from './context/CircuitJsonRowAxis.mjs'

const ANGLES = ['rotation', 'holeRotation']

/**
 * Brings the angles of PCB primitives into the axes of their board, so that a
 * positive angle leads from `x` towards `y`.
 *
 * CircuitJSON counts `y` up and angles counter-clockwise, which is the same.
 * The toolkits for KiCad and Altium Designer write `y` down. The angles of
 * Altium boards are clockwise there, which is the same again. Those of KiCad
 * boards are clockwise on the bottom, but counter-clockwise on the top.
 */
export class CircuitJsonPcbRowTurns {
    /**
     * Returns primitives with angles in the axes of their board.
     * @param {object[]} primitives Primitives with the angles of their rows.
     * @param {object[] | undefined} rows Rows that name the source of the document.
     * @param {unknown} [format] Source format of the document, if known.
     * @returns {object[]} The same list, or one with turned copies.
     */
    static toBoard(primitives, rows, format) {
        return CircuitJsonRowAxis.tool(rows, format) === 'kicad'
            ? primitives.map((primitive) =>
                  CircuitJsonPcbRowTurns.#isOnTop(primitive)
                      ? CircuitJsonPcbRowTurns.#reversed(primitive)
                      : primitive
              )
            : primitives
    }

    /**
     * Tells whether an angle counts as on the top. Texts have a side of their
     * own, everything else turns with its part. Items without a side lie on
     * the board as on the top.
     * @param {object} primitive Primitive with the angles of its row.
     * @returns {boolean}
     */
    static #isOnTop(primitive) {
        const owner =
            primitive.text === undefined
                ? primitive.component
                : primitive.source
        return CircuitJsonPcbPrimitiveFields.side(owner?.layer) !== 'bottom'
    }

    /**
     * Turns the angles of one primitive the other way.
     * @param {object} primitive Primitive with the angles of its row.
     * @returns {object} The same primitive, or a copy if it is turned.
     */
    static #reversed(primitive) {
        const turned = ANGLES.filter((key) => primitive[key])
        return turned.length
            ? {
                  ...primitive,
                  ...Object.fromEntries(
                      turned.map((key) => [key, -primitive[key]])
                  )
              }
            : primitive
    }
}

Object.freeze(CircuitJsonPcbRowTurns.prototype)
Object.freeze(CircuitJsonPcbRowTurns)
