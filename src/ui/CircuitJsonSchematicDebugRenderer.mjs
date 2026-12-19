import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicAnnotationLayout } from './SchematicAnnotationLayout.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'
import { SchematicTextAnchor } from './SchematicTextAnchor.mjs'

/**
 * Renders every standard CircuitJSON schematic debug-object variant.
 */
export class CircuitJsonSchematicDebugRenderer {
    /**
     * Renders one debug object or an empty string for invalid geometry.
     * @param {object} element Debug element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} Debug SVG group.
     */
    static render(element, scale) {
        if (
            element.shape === undefined ||
            element.legacy_shape_omitted === true
        ) {
            return CircuitJsonSchematicDebugRenderer.#legacyRect(element, scale)
        }
        const geometry = CircuitJsonSchematicDebugRenderer.#geometry(
            element,
            String(element.shape || 'rect'),
            scale
        )
        if (!geometry) return ''
        const label = String(element.label ?? element.message ?? '').trim()
        return (
            '<g class="schematic-debug-object" data-schematic-debug-object-id="' +
            CircuitJsonSchematicDebugRenderer.#escape(
                element.schematic_debug_object_id || ''
            ) +
            '"><title>' +
            CircuitJsonSchematicDebugRenderer.#escape(label) +
            '</title>' +
            geometry +
            CircuitJsonSchematicDebugRenderer.#label(element, label, scale) +
            '</g>'
        )
    }

    /**
     * Renders the label of one debug object.
     * @param {object} element Debug element with a valid position.
     * @param {string} label Label text.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG text.
     */
    static #label(element, label, scale) {
        const { point, anchor } = SchematicAnnotationLayout.debug(
            element,
            scale
        )
        const alignment = SchematicTextAnchor.resolve(anchor)
        return (
            '<text x="' +
            CircuitJsonSchematicDebugRenderer.#number(point.x) +
            '" y="' +
            CircuitJsonSchematicDebugRenderer.#number(point.y) +
            '" text-anchor="' +
            alignment.textAnchor +
            '" dominant-baseline="' +
            alignment.baseline +
            '">' +
            CircuitJsonSchematicDebugRenderer.#escape(label) +
            '</text>'
        )
    }

    /**
     * Preserves the original unqualified rectangle markup. The legacy entry
     * keeps it byte-for-byte, canonical drawings add their outline paint.
     * @param {object} element Legacy debug element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} Legacy SVG group.
     */
    static #legacyRect(element, scale) {
        const center = CircuitJsonUnits.optionalPoint(element.center)
        const size = CircuitJsonUnits.optionalSize(element.size || element)
        if (!center || !size) return ''
        const message = String(element.message || '').trim()
        return (
            '<g class="schematic-debug-object" data-schematic-debug-object-id="' +
            CircuitJsonSchematicDebugRenderer.#escape(
                element.schematic_debug_object_id || ''
            ) +
            '"><title>' +
            CircuitJsonSchematicDebugRenderer.#escape(message) +
            '</title><rect x="' +
            CircuitJsonSchematicDebugRenderer.#number(
                center.x - size.width / 2
            ) +
            '" y="' +
            CircuitJsonSchematicDebugRenderer.#number(
                center.y - size.height / 2
            ) +
            '" width="' +
            CircuitJsonSchematicDebugRenderer.#number(size.width) +
            '" height="' +
            CircuitJsonSchematicDebugRenderer.#number(size.height) +
            '"' +
            CircuitJsonSchematicDebugRenderer.#outline(scale) +
            '></rect>' +
            CircuitJsonSchematicDebugRenderer.#label(element, message, scale) +
            '</g>'
        )
    }

    /**
     * Builds the geometry of one shape variant.
     * @param {object} element Debug element.
     * @param {string} shape Standard shape discriminant.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG shape or an empty string for invalid geometry.
     */
    static #geometry(element, shape, scale) {
        if (shape === 'line') {
            const start = CircuitJsonUnits.optionalPoint(element.start)
            const end = CircuitJsonUnits.optionalPoint(element.end)
            if (!start || !end) return ''
            return (
                '<line class="schematic-debug-object__line" x1="' +
                CircuitJsonSchematicDebugRenderer.#number(start.x) +
                '" y1="' +
                CircuitJsonSchematicDebugRenderer.#number(start.y) +
                '" x2="' +
                CircuitJsonSchematicDebugRenderer.#number(end.x) +
                '" y2="' +
                CircuitJsonSchematicDebugRenderer.#number(end.y) +
                '"' +
                CircuitJsonSchematicDebugRenderer.#outline(scale) +
                '></line>'
            )
        }
        const center = CircuitJsonUnits.optionalPoint(element.center)
        if (!center) return ''
        if (shape === 'point') {
            return (
                '<circle class="schematic-debug-object__point" cx="' +
                CircuitJsonSchematicDebugRenderer.#number(center.x) +
                '" cy="' +
                CircuitJsonSchematicDebugRenderer.#number(center.y) +
                '" r="' +
                CircuitJsonSchematicDebugRenderer.#number(
                    scale.debugPointRadius
                ) +
                '"' +
                (scale.canonical
                    ? SchematicDrawingPaint.attributes({
                          fill: SchematicDrawingPaint.defaults.alert
                      })
                    : '') +
                '></circle>'
            )
        }
        const size = CircuitJsonUnits.optionalSize(element.size || element)
        if (!size) return ''
        return (
            '<rect class="schematic-debug-object__rect" x="' +
            CircuitJsonSchematicDebugRenderer.#number(
                center.x - size.width / 2
            ) +
            '" y="' +
            CircuitJsonSchematicDebugRenderer.#number(
                center.y - size.height / 2
            ) +
            '" width="' +
            CircuitJsonSchematicDebugRenderer.#number(size.width) +
            '" height="' +
            CircuitJsonSchematicDebugRenderer.#number(size.height) +
            '"' +
            CircuitJsonSchematicDebugRenderer.#outline(scale) +
            '></rect>'
        )
    }

    /**
     * Builds the outline paint of canonical debug shapes.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG attributes or an empty string.
     */
    static #outline(scale) {
        return scale.canonical
            ? SchematicDrawingPaint.attributes({
                  fill: 'none',
                  stroke: SchematicDrawingPaint.defaults.alert
              })
            : ''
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

    /**
     * Escapes XML text and attribute data.
     * @param {unknown} value Text candidate.
     * @returns {string} Escaped text.
     */
    static #escape(value) {
        return SafeXmlText.escape(value)
    }
}
