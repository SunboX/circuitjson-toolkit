import { SafeSvgPaint } from './SafeSvgPaint.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'

/**
 * Builds SVG drawing attributes for schematic primitive rows.
 */
export class CircuitJsonSchematicSvgPrimitiveAttributes {
    /**
     * Builds optional SVG attributes from common drawing style fields.
     * @param {object} element CircuitJSON element row.
     * @param {{ fill?: boolean, scale?: Record<string, any> }} [options] Attribute options.
     * @returns {string}
     */
    static attributes(element, options = {}) {
        const attributes = []
        const strokeWidth = CircuitJsonSchematicSvgPrimitiveAttributes.#number(
            element?.stroke_width ?? element?.strokeWidth
        )
        const strokeColor = CircuitJsonSchematicSvgPrimitiveAttributes.#text(
            element?.stroke_color ?? element?.strokeColor ?? element?.color
        )
        const fillColor = CircuitJsonSchematicSvgPrimitiveAttributes.#text(
            element?.fill_color ?? element?.fillColor
        )
        const dashArray = CircuitJsonSchematicSvgPrimitiveAttributes.#dashArray(
            element,
            options.scale
        )
        const lineCap =
            CircuitJsonSchematicSvgPrimitiveAttributes.#lineCap(element)

        if (
            strokeWidth !== null &&
            !CircuitJsonSchematicSvgPrimitiveAttributes.#hidesLine(
                element,
                strokeWidth,
                options
            )
        ) {
            attributes.push(
                'stroke-width="' +
                    CircuitJsonSchematicSvgPrimitiveAttributes.#formatNumber(
                        strokeWidth
                    ) +
                    '"'
            )
        }
        const safeStroke = SafeSvgPaint.color(strokeColor)
        const safeFill = SafeSvgPaint.color(fillColor)
        if (safeStroke) {
            attributes.push(
                'stroke="' +
                    CircuitJsonSchematicSvgPrimitiveAttributes.#escapeHtml(
                        safeStroke
                    ) +
                    '"'
            )
        }
        const resolvedFill = CircuitJsonSchematicSvgPrimitiveAttributes.#fill(
            element,
            options,
            safeFill
        )
        if (resolvedFill) {
            attributes.push(
                'fill="' +
                    CircuitJsonSchematicSvgPrimitiveAttributes.#escapeHtml(
                        resolvedFill
                    ) +
                    '"'
            )
        }
        if (dashArray) {
            attributes.push(
                'stroke-dasharray="' +
                    CircuitJsonSchematicSvgPrimitiveAttributes.#escapeHtml(
                        dashArray
                    ) +
                    '"'
            )
        }
        if (lineCap) {
            attributes.push('stroke-linecap="' + lineCap + '"')
        }

        return attributes.length ? ' ' + attributes.join(' ') : ''
    }

    /**
     * Detects a width that would make a whole line disappear. Closed shapes
     * may drop their outline that way, but a line has nothing else to show and
     * takes the default width of the drawing instead.
     * @param {object} element CircuitJSON element row.
     * @param {number} strokeWidth Authored stroke width.
     * @param {{ scale?: Record<string, any> }} options Attribute options.
     * @returns {boolean} Whether the width hides a line.
     */
    static #hidesLine(element, strokeWidth, options) {
        return (
            options.scale?.canonical === true &&
            strokeWidth <= 0 &&
            ['schematic_line', 'schematic_trace'].includes(element?.type)
        )
    }

    /**
     * Resolves deterministic fill semantics for one SVG primitive.
     * @param {object} element CircuitJSON element row.
     * @param {{ fill?: boolean }} options Attribute options.
     * @param {string} safeFill Valid authored fill paint.
     * @returns {string} Explicit SVG fill paint.
     */
    static #fill(element, options, safeFill) {
        if (options.fill === false || element?.is_filled === false) {
            return 'none'
        }
        if (safeFill) return safeFill
        return element?.is_filled === true
            ? SchematicDrawingPaint.defaults.fill
            : 'none'
    }

    /**
     * Resolves a finite number.
     * @param {unknown} value Number candidate.
     * @returns {number | null}
     */
    static #number(value) {
        const number = Number(value)
        return Number.isFinite(number) ? number : null
    }

    /**
     * Resolves non-empty text.
     * @param {unknown} value Text candidate.
     * @returns {string}
     */
    static #text(value) {
        return String(value ?? '').trim()
    }

    /**
     * Resolves a stroke dash array. The default pattern follows the scale of
     * canonical drawings.
     * @param {object} element CircuitJSON element row.
     * @param {Record<string, any>} [scale] Drawing scale.
     * @returns {string}
     */
    static #dashArray(element, scale) {
        const dashLength = CircuitJsonSchematicSvgPrimitiveAttributes.#number(
            element?.dash_length ?? element?.dashLength
        )
        const dashGap = CircuitJsonSchematicSvgPrimitiveAttributes.#number(
            element?.dash_gap ?? element?.dashGap
        )
        if (element?.is_dashed && dashLength !== null) {
            return [dashLength, dashGap ?? dashLength]
                .map((entry) =>
                    CircuitJsonSchematicSvgPrimitiveAttributes.#formatNumber(
                        entry
                    )
                )
                .join(' ')
        }

        const value =
            element?.stroke_dasharray ??
            element?.strokeDasharray ??
            element?.dash_pattern ??
            element?.dashPattern
        const values = Array.isArray(value) ? value : [value]
        const parts = values
            .map((entry) =>
                CircuitJsonSchematicSvgPrimitiveAttributes.#number(entry)
            )
            .filter((entry) => entry !== null)
            .map((entry) =>
                CircuitJsonSchematicSvgPrimitiveAttributes.#formatNumber(entry)
            )

        if (parts.length) return parts.join(' ')
        if (!element?.is_dashed) return ''
        const unit = scale?.canonical ? scale.labelSize : 1
        return [0.4, 0.25]
            .map((part) =>
                CircuitJsonSchematicSvgPrimitiveAttributes.#formatNumber(
                    part * unit
                )
            )
            .join(' ')
    }

    /**
     * Resolves one safe SVG stroke line-cap value.
     * @param {object} element CircuitJSON element row.
     * @returns {'butt' | 'round' | 'square' | ''}
     */
    static #lineCap(element) {
        const value = String(
            element?.stroke_linecap ?? element?.strokeLinecap ?? ''
        )
            .trim()
            .toLowerCase()
        return ['butt', 'round', 'square'].includes(value) ? value : ''
    }

    /**
     * Formats one SVG number.
     * @param {number} value Number value.
     * @returns {string}
     */
    static #formatNumber(value) {
        return Number(Number(value).toFixed(6)).toString()
    }

    /**
     * Escapes markup text.
     * @param {unknown} value Raw value.
     * @returns {string}
     */
    static #escapeHtml(value) {
        return SafeXmlText.escape(value)
    }
}
