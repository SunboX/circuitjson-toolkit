import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { CircuitJsonSchematicSvgPrimitiveAttributes } from './CircuitJsonSchematicSvgPrimitiveAttributes.mjs'
import { SafeSvgPaint } from './SafeSvgPaint.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'

/** Renders hierarchical child-sheet symbols without treating them as pages. */
export class CircuitJsonSchematicSheetSymbolSvgRenderer {
    /**
     * Renders child-sheet symbols in their authored order.
     * @param {object[]} symbols Canonical sheet-symbol rows.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static render(symbols, scale) {
        const markup = (symbols || [])
            .map((symbol, index) => ({ symbol, index }))
            .sort(
                (left, right) =>
                    CircuitJsonSchematicSheetSymbolSvgRenderer.#order(
                        left.symbol
                    ) -
                        CircuitJsonSchematicSheetSymbolSvgRenderer.#order(
                            right.symbol
                        ) || left.index - right.index
            )
            .map(({ symbol }) =>
                CircuitJsonSchematicSheetSymbolSvgRenderer.#symbol(
                    symbol,
                    scale
                )
            )
            .filter(Boolean)
        return markup.length
            ? SchematicDrawingPaint.openGroup(
                  'schematic-sheet-symbols',
                  scale,
                  {
                      fill: SchematicDrawingPaint.defaults.text,
                      'stroke-width': scale.strokeWidth
                  }
              ) +
                  markup.join('') +
                  '</g>'
            : ''
    }

    /**
     * Renders one child-sheet box and its generated name label.
     * @param {object} symbol Sheet-symbol row.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG markup or an empty string.
     */
    static #symbol(symbol, scale) {
        const center = CircuitJsonUnits.optionalPoint(symbol.center)
        const size = CircuitJsonUnits.optionalSize(symbol)
        if (!center || !size || size.width <= 0 || size.height <= 0) return ''
        const sourceFileName = String(symbol.source_file_name || '')
        return (
            '<g class="schematic-sheet-symbol" data-schematic-sheet-symbol-id="' +
            SafeXmlText.escape(symbol.schematic_sheet_symbol_id || '') +
            '"' +
            (sourceFileName
                ? ' data-source-file-name="' +
                  SafeXmlText.escape(sourceFileName) +
                  '"'
                : '') +
            '><rect class="schematic-sheet-symbol__body" x="' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#number(
                center.x - size.width / 2
            ) +
            '" y="' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#number(
                center.y - size.height / 2
            ) +
            '" width="' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#number(size.width) +
            '" height="' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#number(size.height) +
            '"' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#outline(symbol, scale) +
            CircuitJsonSchematicSvgPrimitiveAttributes.attributes(symbol, {
                scale
            }) +
            '></rect>' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#label(symbol, center) +
            '</g>'
        )
    }

    /**
     * Outlines a child-sheet box without an authored stroke color.
     * @param {object} symbol Sheet-symbol row.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG stroke attribute or an empty string.
     */
    static #outline(symbol, scale) {
        const authored = SafeSvgPaint.color(
            symbol.stroke_color ?? symbol.strokeColor ?? symbol.color
        )
        return scale.canonical && !authored
            ? SchematicDrawingPaint.attributes({
                  stroke: SchematicDrawingPaint.defaults.ink
              })
            : ''
    }

    /**
     * Renders the name label that stands in for a name the document does not
     * draw. A symbol with `show_label: false` presents its name through its
     * own rows, or hides it, so it gets no generated label.
     * @param {object} symbol Sheet-symbol row.
     * @param {{ x: number, y: number }} center Symbol center.
     * @returns {string} SVG text markup or an empty string.
     */
    static #label(symbol, center) {
        if (symbol.show_label === false) return ''
        return (
            '<text class="schematic-sheet-symbol__label" x="' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#number(center.x) +
            '" y="' +
            CircuitJsonSchematicSheetSymbolSvgRenderer.#number(center.y) +
            '" text-anchor="middle" dominant-baseline="central">' +
            SafeXmlText.escapeText(symbol.name || '') +
            '</text>'
        )
    }

    /**
     * Resolves one authored render order.
     * @param {object} symbol Sheet-symbol row.
     * @returns {number} Sort value.
     */
    static #order(symbol) {
        return Number.isSafeInteger(symbol?.render_order)
            ? symbol.render_order
            : Number.MAX_SAFE_INTEGER
    }

    /**
     * Formats one deterministic SVG number.
     * @param {number} value Number value.
     * @returns {string} SVG number.
     */
    static #number(value) {
        return Number(Number(value).toFixed(6)).toString()
    }
}

Object.freeze(CircuitJsonSchematicSheetSymbolSvgRenderer.prototype)
Object.freeze(CircuitJsonSchematicSheetSymbolSvgRenderer)
