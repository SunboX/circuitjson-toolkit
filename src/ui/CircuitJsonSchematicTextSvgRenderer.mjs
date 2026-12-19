import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { SafeSvgPaint } from './SafeSvgPaint.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'
import { SchematicTextAnchor } from './SchematicTextAnchor.mjs'
import { SchematicTextBounds } from './SchematicTextBounds.mjs'

/**
 * Renders schematic texts and net labels.
 */
export class CircuitJsonSchematicTextSvgRenderer {
    /**
     * Renders text rows in their given order.
     * @param {object[]} rows Text and net-label rows.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static render(rows, scale) {
        const markup = rows
            .map((row) => CircuitJsonSchematicTextSvgRenderer.#text(row, scale))
            .filter(Boolean)
        return markup.length
            ? SchematicDrawingPaint.openGroup('schematic-texts', scale, {
                  fill: SchematicDrawingPaint.defaults.text
              }) +
                  markup.join('') +
                  '</g>'
            : ''
    }

    /**
     * Renders one text row.
     * @param {object} row Text row.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG text or an empty string.
     */
    static #text(row, scale) {
        const point =
            CircuitJsonUnits.optionalPoint(row.anchor_position) ||
            CircuitJsonUnits.optionalPoint(row.position) ||
            CircuitJsonUnits.optionalPoint(row?.center || row)
        if (!point) return ''
        const x = CircuitJsonSchematicTextSvgRenderer.#number(point.x)
        const y = CircuitJsonSchematicTextSvgRenderer.#number(point.y)
        const fontSize = CircuitJsonUnits.optionalLength(row.font_size)
        const rotation = CircuitJsonUnits.angle(
            row.ccw_rotation ?? row.rotation,
            0
        )
        const anchor = row.anchor || row.anchor_side
        const alignment = anchor ? SchematicTextAnchor.resolve(anchor) : null
        const attributes = ['class="schematic-text"', `x="${x}"`, `y="${y}"`]
        if (fontSize !== null) {
            attributes.push(
                'font-size="' +
                    CircuitJsonSchematicTextSvgRenderer.#number(fontSize) +
                    '"'
            )
        }
        if (alignment) {
            attributes.push('text-anchor="' + alignment.textAnchor + '"')
            if (alignment.baseline) {
                attributes.push(
                    'dominant-baseline="' + alignment.baseline + '"'
                )
            }
        }
        if (rotation) {
            attributes.push(
                'transform="rotate(' +
                    CircuitJsonSchematicTextSvgRenderer.#number(rotation) +
                    ` ${x} ${y})"`
            )
        }
        const text = row.text || row.name || ''
        return (
            '<text ' +
            attributes.join(' ') +
            (scale.canonical
                ? CircuitJsonSchematicTextSvgRenderer.#paint(row.color)
                : '') +
            '>' +
            (scale.canonical
                ? CircuitJsonSchematicTextSvgRenderer.#lines(
                      text,
                      point,
                      fontSize ?? scale.labelSize,
                      alignment?.vertical || 'baseline'
                  )
                : SafeXmlText.escape(text)) +
            '</text>'
        )
    }

    /**
     * Builds the authored text paint.
     * @param {unknown} color Authored color.
     * @returns {string} SVG attributes or an empty string.
     */
    static #paint(color) {
        const paint = SafeSvgPaint.color(color)
        return paint ? ' fill="' + SafeXmlText.escape(paint) + '"' : ''
    }

    /**
     * Renders the lines of one text below each other.
     * @param {unknown} value Text value.
     * @param {{ x: number, y: number }} point Text anchor.
     * @param {number} fontSize Text height.
     * @param {string} vertical Vertical alignment of the whole text block.
     * @returns {string} Escaped text or one span per visible line.
     */
    static #lines(value, point, fontSize, vertical) {
        const lines = String(value).split(/\r?\n/u)
        if (lines.length === 1) return SafeXmlText.escape(value)
        const pitch = fontSize * SchematicTextBounds.lineHeight
        const height = pitch * (lines.length - 1)
        const top =
            point.y -
            (vertical === 'top'
                ? 0
                : vertical === 'center'
                  ? height / 2
                  : height)
        return lines
            .map((line, index) =>
                line.trim()
                    ? '<tspan x="' +
                      CircuitJsonSchematicTextSvgRenderer.#number(point.x) +
                      '" y="' +
                      CircuitJsonSchematicTextSvgRenderer.#number(
                          top + index * pitch
                      ) +
                      '">' +
                      SafeXmlText.escape(line) +
                      '</tspan>'
                    : ''
            )
            .join('')
    }

    /**
     * Formats one finite SVG number.
     * @param {number} value Number candidate.
     * @returns {string} SVG number.
     */
    static #number(value) {
        return Number.isFinite(value)
            ? Number(value.toFixed(6)).toString()
            : '0'
    }
}

Object.freeze(CircuitJsonSchematicTextSvgRenderer.prototype)
Object.freeze(CircuitJsonSchematicTextSvgRenderer)
