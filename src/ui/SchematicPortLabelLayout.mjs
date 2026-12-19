import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'

const OUTWARD = Object.freeze({
    left: 'left',
    right: 'right',
    up: 'up',
    top: 'up',
    down: 'down',
    bottom: 'down'
})
const OPPOSITE = Object.freeze({
    left: 'right',
    right: 'left',
    up: 'down',
    down: 'up'
})
const VECTORS = Object.freeze({
    left: Object.freeze({ x: -1, y: 0 }),
    right: Object.freeze({ x: 1, y: 0 }),
    up: Object.freeze({ x: 0, y: -1 }),
    down: Object.freeze({ x: 0, y: 1 })
})

/**
 * Places schematic port labels where a reader expects them: names inside the
 * symbol next to their port, bare pin numbers outside along the pin.
 * The drawing and its bounds share this one layout.
 */
export class SchematicPortLabelLayout {
    /**
     * Resolves the placement of one port label.
     * @param {object} port Schematic port row.
     * @param {{ x: number, y: number }} center Port position.
     * @param {{ scale: Record<string, any>, isNumber?: boolean, body?: { center: { x: number, y: number } } | null }} options Layout inputs.
     * @returns {{ point: { x: number, y: number }, anchor: string, rotation: number, edge: { x: number, y: number } | null }} Label placement and the point where a pin of stated length meets its symbol.
     */
    static resolve(port, center, options) {
        const { scale } = options
        const inward = scale.canonical
            ? SchematicPortLabelLayout.#inward(port, center, options.body)
            : ''
        if (!inward) {
            return {
                point: { x: center.x + scale.terminalGap, y: center.y },
                anchor: 'center_left',
                rotation: 0,
                edge: null
            }
        }
        const edgeDistance = Math.max(
            0,
            CircuitJsonUnits.optionalLength(
                port.distance_from_component_edge
            ) ?? 0
        )
        const place = options.isNumber
            ? SchematicPortLabelLayout.#outside
            : SchematicPortLabelLayout.#inside
        return {
            ...place(center, inward, edgeDistance, scale),
            edge: edgeDistance
                ? {
                      x: center.x + VECTORS[inward].x * edgeDistance,
                      y: center.y + VECTORS[inward].y * edgeDistance
                  }
                : null
        }
    }

    /**
     * Places a name inside the symbol, reading away from or towards the port.
     * @param {{ x: number, y: number }} center Port position.
     * @param {'left' | 'right' | 'up' | 'down'} inward Direction into the symbol.
     * @param {number} edgeDistance Pin length outside the symbol.
     * @param {{ terminalGap: number }} scale Drawing scale.
     * @returns {{ point: { x: number, y: number }, anchor: string, rotation: number }} Label placement.
     */
    static #inside(center, inward, edgeDistance, scale) {
        const vector = VECTORS[inward]
        const distance = edgeDistance + scale.terminalGap
        return {
            point: {
                x: center.x + vector.x * distance,
                y: center.y + vector.y * distance
            },
            // Vertical labels read upwards, so a label below its port ends
            // there and a label above its port starts there.
            anchor:
                inward === 'right' || inward === 'up'
                    ? 'center_left'
                    : 'center_right',
            rotation: vector.x === 0 ? -90 : 0
        }
    }

    /**
     * Places a pin number beside the pin, on the side away from the symbol.
     * @param {{ x: number, y: number }} center Port position.
     * @param {'left' | 'right' | 'up' | 'down'} inward Direction into the symbol.
     * @param {number} edgeDistance Pin length outside the symbol.
     * @param {{ labelSize: number, terminalGap: number }} scale Drawing scale.
     * @returns {{ point: { x: number, y: number }, anchor: string, rotation: number }} Label placement.
     */
    static #outside(center, inward, edgeDistance, scale) {
        // A port that states its pin length sits at the outer pin end, any
        // other port sits at the symbol edge.
        const side = edgeDistance > 0 ? inward : OPPOSITE[inward]
        const vector = VECTORS[side]
        const along = scale.terminalGap / 2
        const beside = scale.labelSize * 0.15
        const vertical = vector.x === 0
        return {
            point: {
                x: center.x + (vertical ? -beside : vector.x * along),
                y: center.y + (vertical ? vector.y * along : -beside)
            },
            anchor:
                side === 'right' || side === 'up'
                    ? 'bottom_left'
                    : 'bottom_right',
            rotation: vertical ? -90 : 0
        }
    }

    /**
     * Resolves the direction from the port into its symbol.
     * @param {object} port Schematic port row.
     * @param {{ x: number, y: number }} center Port position.
     * @param {{ center: { x: number, y: number } } | null | undefined} body Symbol box with a real size.
     * @returns {'left' | 'right' | 'up' | 'down' | ''} Direction or an empty string without a stated side.
     */
    static #inward(port, center, body) {
        const outward =
            OUTWARD[String(port.side_of_component || '')] ||
            OUTWARD[String(port.facing_direction || port.direction || '')]
        if (!outward) return ''
        const inward = OPPOSITE[outward]
        if (!body) return inward
        // Documents disagree on whether "up" raises or lowers y. A symbol box
        // settles the direction for both conventions.
        const offset = VECTORS[inward].x
            ? body.center.x - center.x
            : body.center.y - center.y
        if (Math.abs(offset) <= 1e-9) return inward
        if (VECTORS[inward].x) return offset > 0 ? 'right' : 'left'
        return offset > 0 ? 'down' : 'up'
    }
}

Object.freeze(SchematicPortLabelLayout.prototype)
Object.freeze(SchematicPortLabelLayout)
