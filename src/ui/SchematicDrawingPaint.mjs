import { SafeSvgPaint } from './SafeSvgPaint.mjs'

const PAINTS = Object.freeze({
    ink: 'var(--schematic-default-ink-color, #008aa3)',
    text: 'var(--schematic-text-color, #121b22)',
    fill: 'var(--schematic-fill-color, #f1d8bd)',
    note: 'var(--schematic-note-border-color, #8a725c)',
    alert: 'var(--schematic-alert-color, #c43a68)',
    sheet: 'var(--schematic-sheet-backdrop-fill, #fdfbf8)',
    sheetBorder: 'var(--schematic-sheet-backdrop-stroke, #dfe2e5)'
})

/**
 * Holds the themeable paints of a schematic drawing and tells the host theme
 * which paints the document states itself.
 */
export class SchematicDrawingPaint {
    /**
     * Returns the paints for everything a document leaves uncolored.
     * @returns {Readonly<Record<string, string>>} Paint by role.
     */
    static get defaults() {
        return PAINTS
    }

    /**
     * Opens one SVG group that hands its default attributes to its children.
     * The legacy entry keeps its original group markup.
     * @param {string} className Group class.
     * @param {Record<string, any>} scale Drawing scale.
     * @param {Record<string, string | number>} attributes Inherited attributes.
     * @returns {string} Opening group tag.
     */
    static openGroup(className, scale, attributes) {
        return (
            '<g class="' +
            className +
            '"' +
            (scale.canonical
                ? SchematicDrawingPaint.attributes(attributes)
                : '') +
            '>'
        )
    }

    /**
     * Serializes trusted drawing attributes.
     * @param {Record<string, string | number>} attributes Attribute values.
     * @returns {string} SVG attributes with a leading space.
     */
    static attributes(attributes) {
        return Object.entries(attributes)
            .map(
                ([name, value]) =>
                    ' ' +
                    name +
                    '="' +
                    (typeof value === 'number'
                        ? Number(value.toFixed(6)).toString()
                        : value) +
                    '"'
            )
            .join('')
    }

    /**
     * Repeats every authored paint as a custom property of the elements that
     * use it. The paint attributes stay literal, so the drawing looks the same
     * everywhere, and a host theme can still derive its own paint from
     * `--schematic-authored-stroke` and `--schematic-authored-fill`.
     * @param {{ elementsByType: Map<string, object[]> }} index Schematic index.
     * @returns {string} SVG style element or an empty string.
     */
    static authoredPalette(index) {
        const paints = new Set()
        for (const [type, elements] of index.elementsByType) {
            if (!type.startsWith('schematic_')) continue
            for (const element of elements) {
                for (const value of [
                    element.stroke_color ?? element.strokeColor,
                    element.fill_color ?? element.fillColor,
                    element.color
                ]) {
                    const paint = SafeSvgPaint.color(value)
                    if (paint) paints.add(paint)
                }
            }
        }
        paints.delete('none')
        const rules = [...paints]
            // A line break would end the quoted selector value.
            .filter((paint) => !/[\n\r\f]/u.test(paint))
            .sort()
            .flatMap((paint) =>
                ['stroke', 'fill'].map(
                    (attribute) =>
                        '.schematic-svg--circuitjson [' +
                        attribute +
                        '="' +
                        paint +
                        '"]{--schematic-authored-' +
                        attribute +
                        ':' +
                        paint +
                        '}'
                )
            )
        return rules.length
            ? '<style class="schematic-authored-palette">' +
                  rules.join('') +
                  '</style>'
            : ''
    }
}

Object.freeze(SchematicDrawingPaint.prototype)
Object.freeze(SchematicDrawingPaint)
