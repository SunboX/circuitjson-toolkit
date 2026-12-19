import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { CircuitJsonSchematicSvgPrimitiveAttributes } from './CircuitJsonSchematicSvgPrimitiveAttributes.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'

/**
 * Renders standard trace edges while preserving legacy line aliases.
 */
export class CircuitJsonSchematicLineRenderer {
    /**
     * Renders all usable standard edges or one legacy fallback segment.
     * @param {object} element Line or trace element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string[]} SVG line elements and junction dots.
     */
    static render(element, scale) {
        if (
            element.type === 'schematic_trace' &&
            Array.isArray(element.edges)
        ) {
            const edges = element.edges
                .map((edge) =>
                    CircuitJsonSchematicLineRenderer.#segment(
                        element,
                        scale,
                        edge?.from,
                        edge?.to
                    )
                )
                .filter(Boolean)
            if (edges.length) {
                return edges.concat(
                    CircuitJsonSchematicLineRenderer.#junctions(element, scale)
                )
            }
        }
        const fallback = CircuitJsonSchematicLineRenderer.#segment(
            element,
            scale
        )
        return fallback ? [fallback] : []
    }

    /**
     * Renders the dots that tell connected traces from crossing ones.
     * @param {object} element Trace element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string[]} SVG circles.
     */
    static #junctions(element, scale) {
        if (!scale.canonical || !Array.isArray(element.junctions)) return []
        return element.junctions
            .map((junction) => CircuitJsonUnits.optionalPoint(junction))
            .filter(Boolean)
            .map(
                (point) =>
                    '<circle class="schematic-junction" cx="' +
                    CircuitJsonSchematicLineRenderer.#number(point.x) +
                    '" cy="' +
                    CircuitJsonSchematicLineRenderer.#number(point.y) +
                    '"' +
                    SchematicDrawingPaint.attributes({
                        r: scale.junctionRadius,
                        fill: SchematicDrawingPaint.defaults.ink,
                        stroke: 'none'
                    }) +
                    '></circle>'
            )
    }

    /**
     * Renders one line segment from explicit endpoints or legacy aliases.
     * @param {object} element Source element.
     * @param {Record<string, any>} scale Drawing scale.
     * @param {unknown} [startValue] Standard edge start.
     * @param {unknown} [endValue] Standard edge end.
     * @returns {string} SVG line or empty string.
     */
    static #segment(element, scale, startValue, endValue) {
        const start = CircuitJsonUnits.optionalPoint(
            startValue !== undefined
                ? startValue
                : {
                      x: element.x1 ?? element.start?.x,
                      y: element.y1 ?? element.start?.y
                  }
        )
        const end = CircuitJsonUnits.optionalPoint(
            endValue !== undefined
                ? endValue
                : {
                      x: element.x2 ?? element.end?.x,
                      y: element.y2 ?? element.end?.y
                  }
        )
        if (!start || !end) return ''
        return (
            '<line class="schematic-wire" x1="' +
            CircuitJsonSchematicLineRenderer.#number(start.x) +
            '" y1="' +
            CircuitJsonSchematicLineRenderer.#number(start.y) +
            '" x2="' +
            CircuitJsonSchematicLineRenderer.#number(end.x) +
            '" y2="' +
            CircuitJsonSchematicLineRenderer.#number(end.y) +
            '"' +
            CircuitJsonSchematicSvgPrimitiveAttributes.attributes(element, {
                fill: false,
                scale
            }) +
            '></line>'
        )
    }

    /**
     * Formats one finite SVG number.
     * @param {unknown} value Number candidate.
     * @returns {string} SVG number.
     */
    static #number(value) {
        const number = Number(value)
        return Number.isFinite(number)
            ? Number(number.toFixed(6)).toString()
            : '0'
    }
}
