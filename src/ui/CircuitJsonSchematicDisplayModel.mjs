import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'

const Y_FIELDS = ['y', 'y1', 'y2']
const POINT_FIELDS = [
    'center',
    'position',
    'anchor_position',
    'start',
    'mid',
    'end',
    'from',
    'to'
]
const POINT_LIST_FIELDS = ['points', 'path', 'junctions']
// Angles that count counter-clockwise on the page. `rotation` is not among
// them: it turns texts clockwise on the page, whichever way `y` counts.
const ANGLE_FIELDS = [
    'ccw_rotation',
    'start_angle_degrees',
    'end_angle_degrees',
    'start_angle',
    'end_angle',
    'startAngle',
    'endAngle'
]

/**
 * Brings schematic rows into the axes of an SVG drawing, in which `y` counts
 * down. Sheets that count `y` up are turned over. Only positions and angles
 * change: texts stay readable, and names of sides and anchors keep their
 * meaning, because they describe the page as a reader sees it.
 */
export class CircuitJsonSchematicDisplayModel {
    /**
     * Resolves the sum of a sheet `y` and the `y` at which it is drawn. A sheet
     * of stated size keeps its area, any other one turns about its origin.
     * @param {{ elementsByType: Map<string, object[]> }} index Schematic index.
     * @param {'up' | 'down'} yAxis Direction in which the sheet counts `y`.
     * @returns {number | null} Sum, or `null` for a sheet that is drawn as it counts.
     */
    static ySum(index, yAxis) {
        if (yAxis !== 'up') return null
        const sheet = (index.elementsByType.get('schematic_sheet') || [])[0]
        const width = CircuitJsonUnits.optionalLength(sheet?.width)
        const height = CircuitJsonUnits.optionalLength(sheet?.height)

        return width !== null && height !== null ? height : 0
    }

    /**
     * Builds the index to draw. A row stays one object in all of its lists.
     * @param {{ elements?: object[], elementsByType: Map<string, object[]> }} index Index in sheet coordinates.
     * @param {number | null} ySum Sum of a sheet `y` and its drawn `y`.
     * @returns {{ elements?: object[], elementsByType: Map<string, object[]> }} Index in drawing coordinates.
     */
    static index(index, ySum) {
        if (ySum === null) return index
        const drawn = new Map()
        const row = (element) => {
            if (!drawn.has(element)) {
                drawn.set(
                    element,
                    CircuitJsonSchematicDisplayModel.#row(element, ySum)
                )
            }
            return drawn.get(element)
        }

        return {
            ...index,
            elements: (index.elements || []).map(row),
            elementsByType: new Map(
                [...index.elementsByType].map(([type, elements]) => [
                    type,
                    elements.map(row)
                ])
            )
        }
    }

    /**
     * Brings rows into drawing coordinates.
     * @param {object[]} rows CircuitJSON rows.
     * @param {number | null} ySum Sum of a sheet `y` and its drawn `y`.
     * @returns {object[]} Rows in drawing coordinates.
     */
    static rows(rows, ySum) {
        return ySum === null
            ? rows
            : rows.map((row) =>
                  CircuitJsonSchematicDisplayModel.#row(row, ySum)
              )
    }

    /**
     * Renders the attribute with which a drawing states how to get from its
     * points to sheet points: `sheetY = sum - drawnY`.
     * @param {number | null} ySum Sum of a sheet `y` and its drawn `y`.
     * @returns {string} SVG root attribute, empty for a sheet that is drawn as it counts.
     */
    static rootAttribute(ySum) {
        return ySum === null
            ? ''
            : ' data-schematic-y-sum="' + Number(ySum.toFixed(6)) + '"'
    }

    /**
     * Turns over one schematic row with all its positions and angles.
     * @param {Record<string, any>} row CircuitJSON row.
     * @param {number} ySum Sum of a sheet `y` and its drawn `y`.
     * @returns {Record<string, any>} Row in drawing coordinates.
     */
    static #row(row, ySum) {
        if (!String(row?.type || '').startsWith('schematic_')) return row
        const point = (value) =>
            CircuitJsonSchematicDisplayModel.#point(value, ySum)
        const drawn = { ...row }
        for (const field of Y_FIELDS) {
            const y = CircuitJsonUnits.optionalLength(row[field])
            if (y !== null) drawn[field] = ySum - y
        }
        for (const field of POINT_FIELDS) {
            if (row[field]) drawn[field] = point(row[field])
        }
        for (const field of POINT_LIST_FIELDS) {
            if (Array.isArray(row[field])) drawn[field] = row[field].map(point)
        }
        if (Array.isArray(row.edges)) {
            drawn.edges = row.edges.map((edge) =>
                edge
                    ? { ...edge, from: point(edge.from), to: point(edge.to) }
                    : edge
            )
        }
        for (const field of ANGLE_FIELDS) {
            const angle = CircuitJsonUnits.optionalAngle(row[field])
            if (angle) drawn[field] = -angle
        }
        if (row.type === 'schematic_arc') {
            drawn.direction = CircuitJsonSchematicDisplayModel.#direction(row)
        }
        return drawn
    }

    /**
     * Resolves the way an arc runs on the page. An arc that states none runs
     * along growing angles, which is counter-clockwise where `y` counts up.
     * @param {Record<string, any>} arc Arc row.
     * @returns {'clockwise' | 'counterclockwise'} Direction on the page.
     */
    static #direction(arc) {
        return arc.direction === 'clockwise' &&
            arc.legacy_direction_omitted !== true
            ? 'clockwise'
            : 'counterclockwise'
    }

    /**
     * Turns over one point. Anything else stays as it is.
     * @param {any} point Point candidate.
     * @param {number} ySum Sum of a sheet `y` and its drawn `y`.
     * @returns {any} Drawn point.
     */
    static #point(point, ySum) {
        const y = CircuitJsonUnits.optionalLength(point?.y)

        return y === null ? point : { ...point, y: ySum - y }
    }
}

Object.freeze(CircuitJsonSchematicDisplayModel.prototype)
Object.freeze(CircuitJsonSchematicDisplayModel)
