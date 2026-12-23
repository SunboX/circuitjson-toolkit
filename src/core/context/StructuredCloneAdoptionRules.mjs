import { OwnKeys } from './OwnKeys.mjs'
import { ProtectedExtensionBinaryBoundary } from './ProtectedExtensionBinaryBoundary.mjs'

const MAX_DEPTH = 256
const UNBOUNDED_BYTES = Number.MAX_SAFE_INTEGER

/**
 * States the rules that every structured-clone adoption pass shares: which
 * values are clone-safe, how a property must look, and how work is accounted.
 */
export class StructuredCloneAdoptionRules {
    /**
     * Rejects a primitive that a structured clone cannot carry.
     * @param {unknown} value Primitive or function candidate.
     * @returns {void}
     */
    static requireCloneSafe(value) {
        if (typeof value === 'function' || typeof value === 'symbol') {
            throw new TypeError(
                'Canonical asset source must contain clone-safe data.'
            )
        }
    }

    /**
     * Rejects containers beyond the supported nesting.
     * @param {number} depth Container depth below the graph root.
     * @returns {void}
     */
    static requireDepth(depth) {
        if (!StructuredCloneAdoptionRules.allowsDepth(depth)) {
            throw new TypeError('Canonical asset source is nested too deeply.')
        }
    }

    /**
     * Returns whether containers may be nested as deep as this.
     * @param {number} depth Container depth below the graph root.
     * @returns {boolean} Whether the nesting is supported.
     */
    static allowsDepth(depth) {
        return depth <= MAX_DEPTH
    }

    /**
     * Rejects record keys that are not strings.
     * @param {PropertyKey} key Own record key.
     * @returns {void}
     */
    static requireStringKey(key) {
        if (typeof key !== 'string') {
            throw new TypeError('Canonical asset source keys must be strings.')
        }
    }

    /**
     * Returns whether a container is a plain array or a plain record.
     * @param {boolean} array Whether the container is an array.
     * @param {object | null} prototype Captured prototype.
     * @returns {boolean} Whether the container needs no normalization.
     */
    static plain(array, prototype) {
        return array
            ? prototype === Array.prototype
            : prototype === Object.prototype || prototype === null
    }

    /**
     * Reads all own keys of one container.
     * @param {object} value Inspected container.
     * @returns {PropertyKey[]} Own keys.
     */
    static ownKeys(value) {
        try {
            return OwnKeys.of(value)
        } catch {
            throw StructuredCloneAdoptionRules.uninspectable()
        }
    }

    /**
     * Locks the property set of one acquired container.
     * @param {object} value Acquired container.
     * @returns {void}
     */
    static preventExtensions(value) {
        try {
            Object.preventExtensions(value)
        } catch {
            throw new TypeError(
                'Canonical asset source could not be adopted safely.'
            )
        }
    }

    /**
     * Adds one property to a container that the adoption has created itself.
     * @param {object} target Fresh container.
     * @param {string | number} key Property key.
     * @param {unknown} value Adopted value.
     * @returns {void}
     */
    static define(target, key, value) {
        // Assigning an inherited name such as `__proto__` would not create it.
        if (key in target) {
            Object.defineProperty(target, key, {
                configurable: true,
                enumerable: true,
                value,
                writable: true
            })
            return
        }
        target[key] = value
    }

    /**
     * Reads the prototype of one inspected value.
     * @param {object} value Inspected value.
     * @returns {object | null} Prototype.
     */
    static prototypeOf(value) {
        try {
            return Object.getPrototypeOf(value)
        } catch {
            throw StructuredCloneAdoptionRules.uninspectable()
        }
    }

    /**
     * Reads one property of a container that is copied because it is closed.
     * Binary values that an earlier adoption protects come from their getters,
     * which return copies.
     * @param {object} owner Property owner.
     * @param {string | number} key Property key.
     * @returns {unknown} Property value.
     */
    static closedValue(owner, key) {
        const descriptor = StructuredCloneAdoptionRules.descriptor(owner, key)
        const binary = ProtectedExtensionBinaryBoundary.read(descriptor)
        if (binary.trusted) return binary.value
        StructuredCloneAdoptionRules.requireData(descriptor)
        return descriptor.value
    }

    /**
     * Reads one property of an extensible container, which has to be as
     * ordinary as the structured-clone algorithm creates it.
     * @param {object} owner Property owner.
     * @param {string | number} key Property key.
     * @returns {unknown} Property value.
     */
    static ordinaryValue(owner, key) {
        const descriptor = StructuredCloneAdoptionRules.descriptor(owner, key)
        StructuredCloneAdoptionRules.requireData(descriptor)
        if (descriptor.configurable !== true || descriptor.writable !== true) {
            throw new TypeError(
                'Structured-cloned metadata must expose ordinary data properties.'
            )
        }
        return descriptor.value
    }

    /**
     * Reads the descriptor of one property that has to exist.
     * @param {object} owner Property owner.
     * @param {string | number} key Property key.
     * @returns {PropertyDescriptor} Own property descriptor.
     */
    static descriptor(owner, key) {
        let descriptor
        try {
            descriptor = Object.getOwnPropertyDescriptor(owner, key)
        } catch {
            descriptor = undefined
        }
        if (descriptor === undefined) {
            throw new TypeError(
                'Canonical asset source properties could not be inspected.'
            )
        }
        return descriptor
    }

    /**
     * Rejects accessors and hidden properties.
     * @param {PropertyDescriptor} descriptor Own property descriptor.
     * @returns {void}
     */
    static requireData(descriptor) {
        if (!('value' in descriptor) || descriptor.enumerable !== true) {
            throw new TypeError(
                'Canonical asset source may contain only enumerable data properties.'
            )
        }
    }

    /**
     * Creates the failure for containers that refuse their inspection.
     * @returns {TypeError} Normalized failure.
     */
    static uninspectable() {
        return new TypeError(
            'Canonical asset source could not be inspected safely.'
        )
    }

    /**
     * Creates the failure for arrays with holes or additional properties.
     * @returns {TypeError} Normalized failure.
     */
    static sparse() {
        return new TypeError(
            'Canonical asset source arrays must be dense and plain.'
        )
    }

    /**
     * Freezes one completely validated container.
     * @param {object} container Owned container.
     * @returns {void}
     */
    static freeze(container) {
        try {
            Object.freeze(container)
        } catch {
            throw new TypeError(
                'Canonical document values could not be frozen safely.'
            )
        }
    }

    /**
     * Reserves bounded traversal work.
     * @param {Record<string, any>} state Capture state.
     * @param {number} count Additional items.
     * @returns {void}
     */
    static reserve(state, count) {
        const items = state.items + count
        if (!(items <= state.maxItems)) {
            throw new TypeError(`${state.label} is too large.`)
        }
        state.items = items
    }

    /**
     * Reserves bounded binary or text bytes.
     * @param {Record<string, any>} state Capture state.
     * @param {number} count Additional bytes.
     * @returns {void}
     */
    static reserveBytes(state, count) {
        if (state.maxBytes === UNBOUNDED_BYTES) return
        const bytes = state.bytes + count
        if (!(bytes <= state.maxBytes)) {
            throw new TypeError(`${state.label} is too large.`)
        }
        state.bytes = bytes
    }
}

Object.freeze(StructuredCloneAdoptionRules.prototype)
Object.freeze(StructuredCloneAdoptionRules)
