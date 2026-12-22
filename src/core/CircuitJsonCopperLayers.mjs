import { CIRCUIT_JSON_UPSTREAM_VARIANT_SETS } from './CircuitJsonUpstreamSchema.mjs'

const NAMES = new Set(CIRCUIT_JSON_UPSTREAM_VARIANT_SETS.pcbCopperLayers)
const INNER_NAME = /^inner(\d+)$/u

/**
 * Names the copper layers CircuitJSON knows, as the pinned schema lists them.
 */
export class CircuitJsonCopperLayers {
    /**
     * Returns the largest number of copper layers one board can name.
     * @returns {number} Layer count.
     */
    static get maximumCount() {
        return NAMES.size
    }

    /**
     * Returns whether a text names a copper layer.
     * @param {unknown} name Layer name.
     * @returns {boolean} Whether the schema lists the name.
     */
    static has(name) {
        return NAMES.has(name)
    }

    /**
     * Returns the place of an inner layer below the top layer.
     * @param {unknown} name Layer name.
     * @returns {number} Place from 1, or 0 for any other name.
     */
    static innerPlace(name) {
        if (!NAMES.has(name)) return 0
        return Number(INNER_NAME.exec(name)?.[1] ?? 0)
    }
}

Object.freeze(CircuitJsonCopperLayers.prototype)
Object.freeze(CircuitJsonCopperLayers)
