import { CircuitJsonPcbPrimitiveBuilder } from './CircuitJsonPcbPrimitiveBuilder.mjs'
import { CircuitJsonDocumentContext } from './context/CircuitJsonDocumentContext.mjs'

const Y_DOWN_FORMATS = new Set(['altium', 'kicad'])
const Y_DOWN_SOFTWARE = new Set(['altium designer', 'kicad'])

/**
 * Tells how the board rows of a CircuitJSON model count. CircuitJSON counts `y`
 * up. The toolkits for KiCad and Altium Designer keep the axes of their source
 * files instead, and name the source.
 */
export class CircuitJsonPcbRowConventions {
    /**
     * Resolves the direction in which the board rows of a document count `y`.
     * @param {object | object[]} documentModel DocumentResult, CircuitJSON model, or prepared context.
     * @returns {'up' | 'down'} Direction of `y` as seen from the top.
     */
    static yAxis(documentModel) {
        const isContext = documentModel instanceof CircuitJsonDocumentContext
        const source = isContext
            ? documentModel.source
            : CircuitJsonPcbRowConventions.#ownData(documentModel, 'source')
        const format = CircuitJsonPcbRowConventions.#name(
            CircuitJsonPcbRowConventions.#ownData(source, 'format')
        )
        if (Y_DOWN_FORMATS.has(format)) return 'down'

        const model = isContext
            ? documentModel.model
            : CircuitJsonPcbRowConventions.#ownData(documentModel, 'model')
        const rows = Array.isArray(model)
            ? model
            : CircuitJsonPcbPrimitiveBuilder.elements(documentModel)
        const metadata = rows.find(
            (element) => element?.type === 'source_project_metadata'
        )
        const software = CircuitJsonPcbRowConventions.#name(
            metadata?.software_used_string
        )

        return Y_DOWN_SOFTWARE.has(software) ? 'down' : 'up'
    }

    /**
     * Reads one own data field without running an accessor.
     * @param {unknown} value Object candidate.
     * @param {string} field Field name.
     * @returns {unknown} Field value or `undefined`.
     */
    static #ownData(value, field) {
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
