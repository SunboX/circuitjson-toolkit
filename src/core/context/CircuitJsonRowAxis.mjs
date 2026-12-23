const TOOL_FORMATS = new Set(['altium', 'kicad'])
const TOOL_SOFTWARE = new Map([
    ['altium designer', 'altium'],
    ['kicad', 'kicad']
])

/**
 * Tells in which direction CircuitJSON rows count `y`. Reads data fields only
 * and never runs an accessor, so unchecked rows can be asked, too.
 */
export class CircuitJsonRowAxis {
    /**
     * Resolves the direction from the format of a document or, without a known
     * one, from the program that its rows name.
     * @param {unknown} rows CircuitJSON rows.
     * @param {unknown} [format] Source format of the document.
     * @returns {'up' | 'down'} Direction of `y`.
     */
    static resolve(rows, format) {
        return CircuitJsonRowAxis.tool(rows, format) ? 'down' : 'up'
    }

    /**
     * Resolves the program whose toolkit wrote the rows. These toolkits keep
     * the directions of their source files instead of those of CircuitJSON.
     * @param {unknown} rows CircuitJSON rows.
     * @param {unknown} [format] Source format of the document.
     * @returns {'altium' | 'kicad' | undefined} Program, or nothing for rows that count as CircuitJSON does.
     */
    static tool(rows, format) {
        const known = CircuitJsonRowAxis.#name(format)
        if (TOOL_FORMATS.has(known)) return known
        const metadata = (Array.isArray(rows) ? rows : []).find(
            (row) =>
                CircuitJsonRowAxis.ownData(row, 'type') ===
                'source_project_metadata'
        )
        return TOOL_SOFTWARE.get(
            CircuitJsonRowAxis.#name(
                CircuitJsonRowAxis.ownData(metadata, 'software_used_string')
            )
        )
    }

    /**
     * Resolves the direction that a source format alone settles.
     * @param {unknown} format Source format of the document.
     * @returns {'down' | undefined} Direction of `y`, if the format settles it.
     */
    static ofFormat(format) {
        return TOOL_FORMATS.has(CircuitJsonRowAxis.#name(format))
            ? 'down'
            : undefined
    }

    /**
     * Reads one own data field without running an accessor.
     * @param {unknown} value Object candidate.
     * @param {string} field Field name.
     * @returns {unknown} Field value or `undefined`.
     */
    static ownData(value, field) {
        if (!value || typeof value !== 'object') return undefined
        try {
            return Object.getOwnPropertyDescriptor(value, field)?.value
        } catch {
            return undefined
        }
    }

    /**
     * Normalizes the name of a format or program.
     * @param {unknown} value Name candidate.
     * @returns {string} Lower-case name or an empty string.
     */
    static #name(value) {
        return typeof value === 'string' ? value.trim().toLowerCase() : ''
    }
}

Object.freeze(CircuitJsonRowAxis.prototype)
Object.freeze(CircuitJsonRowAxis)
