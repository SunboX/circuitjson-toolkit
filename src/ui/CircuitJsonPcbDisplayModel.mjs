/**
 * Brings a PCB primitive model into the axes of an SVG drawing, in which `y`
 * counts down. Boards that count `y` up are turned over about the middle of
 * their bounds, so the drawing keeps its area. Only positions and angles
 * change: texts stay readable and still turn counter-clockwise.
 *
 * The primitive model itself stays in board coordinates. Interaction,
 * inspection, and measurement read it.
 */
export class CircuitJsonPcbDisplayModel {
    /**
     * Resolves the sum of a board `y` and the `y` at which it is drawn.
     * @param {{ bounds: { minY: number, maxY: number } }} model Primitive model.
     * @param {'up' | 'down'} yAxis Direction in which the board counts `y`.
     * @returns {number | null} Sum, or `null` for a board that is drawn as it counts.
     */
    static ySum(model, yAxis) {
        return yAxis === 'up' ? model.bounds.minY + model.bounds.maxY : null
    }

    /**
     * Builds the model to draw.
     * @param {Record<string, any>} model Primitive model in board coordinates.
     * @param {number | null} ySum Sum of a board `y` and its drawn `y`.
     * @returns {Record<string, any>} Model in drawing coordinates.
     */
    static build(model, ySum) {
        if (ySum === null) return model

        const row = (entry) => CircuitJsonPcbDisplayModel.#row(entry, ySum)
        const rows = (entries) => (entries || []).map(row)

        return {
            ...model,
            primitives: rows(model.primitives),
            components: rows(model.components),
            groups: rows(model.groups),
            anchorOffsets: rows(model.anchorOffsets),
            airwires: rows(model.airwires),
            traceLengths: rows(model.traceLengths),
            diagnostics: rows(model.diagnostics)
        }
    }

    /**
     * Renders the attribute with which a drawing states how to get from its
     * points to board points: `boardY = sum - drawnY`.
     * @param {number | null} ySum Sum of a board `y` and its drawn `y`.
     * @returns {string} SVG root attribute, empty for a board that is drawn as it counts.
     */
    static rootAttribute(ySum) {
        return ySum === null
            ? ''
            : ' data-pcb-y-sum="' + Number(ySum.toFixed(6)) + '"'
    }

    /**
     * Turns over one row with all its positions and angles.
     * @param {Record<string, any>} row Primitive, component, or overlay row.
     * @param {number} ySum Sum of a board `y` and its drawn `y`.
     * @returns {Record<string, any>} Row in drawing coordinates.
     */
    static #row(row, ySum) {
        const drawn = { ...row }
        for (const key of ['y', 'y1', 'y2', 'holeY']) {
            if (row[key] !== undefined && row[key] !== null) {
                drawn[key] = ySum - Number(row[key])
            }
        }
        for (const key of ['point', 'start', 'end']) {
            if (row[key]) {
                drawn[key] = CircuitJsonPcbDisplayModel.#point(row[key], ySum)
            }
        }
        if (Array.isArray(row.points)) {
            drawn.points = CircuitJsonPcbDisplayModel.#points(row.points, ySum)
        }
        if (Array.isArray(row.rings)) {
            drawn.rings = row.rings.map((ring) => ({
                ...ring,
                points: CircuitJsonPcbDisplayModel.#points(
                    ring?.points || [],
                    ySum
                )
            }))
        }
        if (row.bounds) {
            drawn.bounds = {
                ...row.bounds,
                minY: ySum - row.bounds.maxY,
                maxY: ySum - row.bounds.minY
            }
        }
        for (const key of ['rotation', 'holeRotation']) {
            if (row[key]) drawn[key] = -Number(row[key])
        }
        return drawn
    }

    /**
     * Turns over a list of points.
     * @param {{ x: number, y: number }[]} points Board points.
     * @param {number} ySum Sum of a board `y` and its drawn `y`.
     * @returns {{ x: number, y: number }[]} Drawn points.
     */
    static #points(points, ySum) {
        return points.map((point) =>
            CircuitJsonPcbDisplayModel.#point(point, ySum)
        )
    }

    /**
     * Turns over one point.
     * @param {{ x: number, y: number }} point Board point.
     * @param {number} ySum Sum of a board `y` and its drawn `y`.
     * @returns {{ x: number, y: number }} Drawn point.
     */
    static #point(point, ySum) {
        return { ...point, y: ySum - Number(point.y) }
    }
}
