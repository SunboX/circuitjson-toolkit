import { CIRCUIT_JSON_UPSTREAM_VARIANT_SETS } from './CircuitJsonUpstreamSchema.mjs'

const NAMES = new Set(CIRCUIT_JSON_UPSTREAM_VARIANT_SETS.pcbCopperLayers)
const INNER_NAME = /^inner(\d+)$/u
const ANY_INNER_NAME = /^(?:inner|in)0*([1-9]\d*)(?:[._]cu)?$/iu
const LAST_INNER_PLACE = Math.max(
    ...[...NAMES].map((name) => Number(INNER_NAME.exec(name)?.[1] ?? 0))
)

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
     * Returns the name of an inner layer. Deeper layers than CircuitJSON knows
     * share the last name, since copper inside of a board must not appear on
     * its outside.
     * @param {unknown} name Layer name such as `inner12` or `In12.Cu`.
     * @returns {string} Name that the schema lists, or an empty text for any other layer.
     */
    static innerName(name) {
        const place = Number(ANY_INNER_NAME.exec(String(name ?? ''))?.[1] ?? 0)
        return place ? 'inner' + Math.min(place, LAST_INNER_PLACE) : ''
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
