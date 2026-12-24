import { WorkProgress } from '../WorkProgress.mjs'
import { OwnKeys } from './OwnKeys.mjs'

const SMALL_CONTAINER_PROPERTIES = 8

/**
 * Collects JSON-shaped model values and freezes them only after validation.
 */
export class CircuitJsonModelFreezeTraversal {
    #cyclic = false
    #enabled
    #model
    #seen
    #targets = []
    #unsupportedAccessor = false
    #unsupportedContainer = false
    #unsupportedShape = false
    #visiting

    /**
     * Creates a postorder model freeze traversal.
     * @param {object[]} model Root CircuitJSON model.
     * @param {boolean} enabled Whether values should be collected.
     */
    constructor(model, enabled) {
        this.#enabled = enabled
        this.#model = model
        this.#seen = new Set()
        this.#visiting = new Set()
        this.visit(model)
    }

    /**
     * Visits one value in iterative child-first order.
     * @param {unknown} value Candidate model value.
     * @returns {void}
     */
    visit(value) {
        const frames = []
        let stop = 0
        this.#enter(value, frames)
        while (frames.length > 0) {
            const frame = frames[frames.length - 1]
            if (frames.length === 1 && frame.index >= stop) {
                stop = WorkProgress.at(frame.index, frame.count)
            }
            if (frame.index < frame.count) {
                const child = this.#property(
                    frame.value,
                    frame.keys,
                    frame.index
                )
                frame.index += 1
                this.#enter(child, frames)
                continue
            }
            frames.pop()
            this.#visiting.delete(frame.value)
            this.#collect(frame.value)
        }
    }

    /**
     * Visits one value and opens it when it holds further containers.
     * @param {unknown} value Candidate model value.
     * @param {object[]} frames Open containers, innermost last.
     * @returns {void}
     */
    #enter(value, frames) {
        if (typeof value === 'function') this.#unsupportedContainer = true
        if (value === null || typeof value !== 'object') return
        const array = Array.isArray(value)
        if (!CircuitJsonModelFreezeTraversal.#plain(value, array)) {
            this.#unsupportedContainer = true
            return
        }
        const ownKeys = OwnKeys.of(value)
        const keys = array ? null : ownKeys
        let count = ownKeys.length
        if (array) {
            // A dense array owns nothing but its items and its length.
            count = value.length
            if (ownKeys.length !== count + 1) {
                this.#unsupportedShape = true
                count = 0
            }
        }
        // Small containers of primitives, such as points, are cheaper to read
        // again than to remember, and they cannot be part of a cycle.
        const large = count > SMALL_CONTAINER_PROPERTIES
        if (large && !this.#remember(value)) return
        let index = 0
        while (index < count) {
            const child = this.#property(value, keys, index)
            if (typeof child === 'function') this.#unsupportedContainer = true
            if (typeof child === 'object' && child !== null) break
            index += 1
        }
        if (index === count) {
            this.#collect(value)
            return
        }
        if (!large && !this.#remember(value)) return
        this.#visiting.add(value)
        frames.push({ count, index, keys, value })
    }

    /**
     * Notes one container and detects a visit from within itself.
     * @param {object} value Plain container.
     * @returns {boolean} Whether the container is visited for the first time.
     */
    #remember(value) {
        const known = this.#seen.size
        this.#seen.add(value)
        if (this.#seen.size > known) return true
        if (this.#visiting.has(value)) this.#cyclic = true
        return false
    }

    /**
     * Collects one completely visited container for the final lock.
     * @param {object} value Plain container.
     * @returns {void}
     */
    #collect(value) {
        if (this.#enabled) this.#targets.push(value)
    }

    /**
     * Reads one property and notes everything but plain enumerable data.
     * @param {object} owner Plain container.
     * @param {PropertyKey[] | null} keys Record keys, or null for arrays.
     * @param {number} index Property position.
     * @returns {unknown} Property value, or undefined for rejected properties.
     */
    #property(owner, keys, index) {
        const key = keys === null ? index : keys[index]
        const descriptor = Object.getOwnPropertyDescriptor(owner, key)
        if (descriptor === undefined || !('value' in descriptor)) {
            this.#unsupportedAccessor = true
            return undefined
        }
        if (typeof key === 'symbol' || descriptor.enumerable !== true) {
            this.#unsupportedShape = true
            return undefined
        }
        return descriptor.value
    }

    /**
     * Returns immutable-model shape errors found during traversal.
     * @returns {string[]} Validation errors.
     */
    errors() {
        const errors = []
        if (this.#unsupportedContainer) {
            errors.push(
                'Immutable CircuitJSON models may contain only primitives, plain objects and arrays.'
            )
        }
        if (this.#unsupportedAccessor) {
            errors.push(
                'Immutable CircuitJSON models may contain only data properties.'
            )
        }
        if (this.#unsupportedShape) {
            errors.push(
                'Immutable CircuitJSON models must use dense arrays and enumerable string-keyed properties.'
            )
        }
        if (this.#cyclic) {
            errors.push('Immutable CircuitJSON models must not contain cycles.')
        }
        return errors
    }

    /**
     * Freezes collected values when the complete model passed validation.
     * @param {boolean} valid Whether validation succeeded.
     * @returns {void}
     */
    commit(valid) {
        if (!this.#enabled || !valid) return
        for (const target of this.#targets) Object.freeze(target)
    }

    /**
     * Returns true for arrays and true plain object records.
     * @param {object} value Candidate.
     * @param {boolean} array Whether the candidate is an array.
     * @returns {boolean}
     */
    static #plain(value, array) {
        const prototype = Object.getPrototypeOf(value)
        return array
            ? prototype === Array.prototype
            : prototype === Object.prototype || prototype === null
    }
}

Object.freeze(CircuitJsonModelFreezeTraversal.prototype)
Object.freeze(CircuitJsonModelFreezeTraversal)
