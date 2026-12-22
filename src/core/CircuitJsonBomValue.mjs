const ELECTRICAL_FIELDS = Object.freeze([
    'value',
    'resistance',
    'capacitance',
    'inductance',
    'frequency',
    'voltage'
])

const DISPLAY_FIELDS = Object.freeze([
    'display_value',
    'display_resistance',
    'display_capacitance',
    'display_inductance',
    'display_max_resistance'
])

/**
 * Resolves the value of one source component for the BOM and for placement rows.
 */
export class CircuitJsonBomValue {
    /**
     * Resolves the value that identifies a BOM group. Electrical fields come
     * first; a component that only carries a display label is identified by
     * that label, so parts with different labels never share one row.
     * @param {object} component Source component.
     * @returns {string} Group value or an empty string.
     */
    static resolve(component) {
        return (
            CircuitJsonBomValue.#firstText(component, ELECTRICAL_FIELDS) ||
            CircuitJsonBomValue.displayLabel(component)
        )
    }

    /**
     * Resolves the authored display label of one component.
     * @param {object} component Source component.
     * @returns {string} Display label or an empty string.
     */
    static displayLabel(component) {
        return CircuitJsonBomValue.#firstText(component, DISPLAY_FIELDS)
    }

    /**
     * Returns the first field that holds visible text. Producers write an
     * empty string for an unknown value, so it counts as missing.
     * @param {object} component Source component.
     * @param {readonly string[]} fields Field names in order of precedence.
     * @returns {string} Trimmed text or an empty string.
     */
    static #firstText(component, fields) {
        for (const field of fields) {
            const text = String(component?.[field] ?? '').trim()
            if (text) return text
        }
        return ''
    }
}
