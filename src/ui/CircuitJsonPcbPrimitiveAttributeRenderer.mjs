import { PcbObjectCategories } from '../core/PcbObjectCategories.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'

/** Categories that the class of a shape already tells. */
const CLASS_CATEGORIES = { pad: 'pads', track: 'tracks' }

/**
 * Renders shared SVG attributes for CircuitJSON PCB primitives.
 */
export class CircuitJsonPcbPrimitiveAttributeRenderer {
    /**
     * Renders data, paint, and style attributes for one primitive.
     * @param {object} primitive Primitive row.
     * @returns {string}
     */
    static render(primitive) {
        const attributes = []
        const add = (name, value) => {
            if (!value || !String(value).trim()) return
            attributes.push(name + '="' + this.#escapeHtml(value) + '"')
        }
        const covered = primitive.coveredWithSolderMask
        add('data-pcb-primitive-id', primitive.id)
        add('data-layer', primitive.layer)
        add('data-net', primitive.netName)
        add('data-component-key', primitive.componentKey)
        add('data-footprint-id', primitive.footprintId)
        add('data-pcb-group-ids', (primitive.groupIds || []).join(' '))
        add('data-subcircuit-ids', (primitive.subcircuitIds || []).join(' '))
        add('data-source-net-id', primitive.sourceNetId)
        add('data-net-color', primitive.netColor)
        add('data-knockout', primitive.isKnockout ? 'true' : '')
        add('data-pcb-component-side', this.#componentSide(primitive))
        add(
            'data-solder-mask-covered',
            covered === undefined || covered === null
                ? ''
                : String(Boolean(covered))
        )
        add('data-primitive-kind', primitive.kind)
        add('data-pcb-objects', this.#objectCategories(primitive))
        attributes.push(...this.#paintAttributes(primitive))
        const style = this.#styleAttribute(primitive)
        if (style) attributes.push(style)
        return attributes.join(' ')
    }

    /**
     * Lists the categories of board objects that a primitive belongs to, by the
     * names that the option `hiddenObjects` knows. Pads and tracks without a
     * part go without them, as their class tells the only one. Drilled
     * primitives consist of several shapes and name theirs by themselves.
     * @param {object} primitive Primitive row.
     * @returns {string}
     */
    static #objectCategories(primitive) {
        if (primitive.kind === 'via') return ''
        const categories = PcbObjectCategories.of(primitive).join(' ')
        return categories === CLASS_CATEGORIES[primitive.kind] ? '' : categories
    }

    /**
     * Resolves a primitive side from explicit side or layer metadata.
     * @param {object} primitive Primitive row.
     * @returns {string}
     */
    static #componentSide(primitive) {
        const side = String(primitive.side || '')
            .trim()
            .toLowerCase()
        if (side === 'top' || side === 'bottom') return side
        const layer = String(primitive.layer || '')
            .trim()
            .toLowerCase()
        return layer === 'top' || layer === 'bottom' ? layer : ''
    }

    /**
     * Builds an inline style attribute for primitive metadata.
     * @param {object} primitive Primitive row.
     * @returns {string}
     */
    static #styleAttribute(primitive) {
        const netColor = this.#safeColor(primitive.netColor)
        if (!netColor) return ''
        return 'style="--pcb-net-color: ' + netColor + '"'
    }

    /**
     * Builds explicit SVG paint attributes for documentation primitives.
     * @param {object} primitive Primitive row.
     * @returns {string[]}
     */
    static #paintAttributes(primitive) {
        const attributes = []
        const stroke = this.#safeColor(primitive.strokeColor)
        const fill = this.#safeColor(primitive.fillColor)
        const dashArray = this.#safeDashArray(primitive.dashArray)
        if (stroke) attributes.push('stroke="' + stroke + '"')
        if (fill) attributes.push('fill="' + fill + '"')
        if (dashArray) {
            attributes.push(
                'stroke-dasharray="' + this.#escapeHtml(dashArray) + '"'
            )
        }
        return attributes
    }

    /**
     * Returns a color safe for SVG attributes and CSS variables.
     * @param {unknown} value Color candidate.
     * @returns {string}
     */
    static #safeColor(value) {
        const text = String(value || '').trim()
        return /^#[0-9a-f]{3,8}$/iu.test(text) ? text : ''
    }

    /**
     * Returns a numeric dash array safe for SVG attributes.
     * @param {unknown} value Dash array candidate.
     * @returns {string}
     */
    static #safeDashArray(value) {
        if (!value) return ''
        const parts = String(value).trim().split(/\s+/u).filter(Boolean)
        if (!parts.length) return ''
        return parts.every((part) => Number.isFinite(Number(part)))
            ? parts.join(' ')
            : ''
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
