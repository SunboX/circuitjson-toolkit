import { BinaryDataSnapshot } from './BinaryDataSnapshot.mjs'
import { ProtectedExtensionBinaryBoundary } from './ProtectedExtensionBinaryBoundary.mjs'
import { StructuredCloneAdoptionRules } from './StructuredCloneAdoptionRules.mjs'
import { StructuredCloneCollectionNormalizer } from './StructuredCloneCollectionNormalizer.mjs'
import { StructuredCloneFinishedContainers } from './StructuredCloneFinishedContainers.mjs'
import { StructuredCloneTextAccounting } from './StructuredCloneTextAccounting.mjs'

/**
 * Adopts one structured-clone graph in a single uninterrupted pass.
 *
 * No foreign code can run between the inspection of a property and the lock of
 * its container, so every property is read exactly once. The complete graph is
 * validated before anything in it is replaced, protected, or frozen.
 */
export class StructuredCloneDirectPass {
    #binaries = new Set()
    #binaryCaptures = []
    #capture
    #closed = 0
    #containers = []
    #finished
    #operations
    #replacements = []
    #seen
    #state

    /**
     * Creates one pass over isolated candidate accounting state.
     * @param {Record<string, any>} state Candidate accounting state.
     * @param {(value: unknown, state: Record<string, any>, depth: number) => unknown} capture Fallback for dates and regular expressions.
     * @param {boolean} [exact] Whether containers of earlier adoptions are counted anew.
     */
    constructor(state, capture, exact = false) {
        this.#capture = capture
        this.#finished = new StructuredCloneFinishedContainers(state, exact)
        this.#seen = state.seen
        this.#state = state
        this.#operations = {
            adopt: (child, depth) => this.#adoptEntry(child, depth),
            checkpoint: () => [],
            own: (entries) => this.#own(entries),
            remember: (source, result) => this.#seen.set(source, result),
            reserve: (count) =>
                StructuredCloneAdoptionRules.reserve(this.#state, count)
        }
    }

    /**
     * Returns whether the accounted work relies on earlier adoptions.
     * @returns {boolean} Whether the accounted work is an estimate.
     */
    get estimated() {
        return this.#finished.estimated
    }

    /**
     * Validates one complete graph without changing anything in it.
     * @param {unknown} root Structured-clone graph root.
     * @returns {unknown} Adopted graph that still has to be sealed.
     */
    inspect(root) {
        return this.#adopt(root, 0)
    }

    /**
     * Normalizes and deeply freezes the graph that has been validated.
     * @returns {void}
     */
    seal() {
        for (const { key, owner, value } of this.#replacements) {
            Object.defineProperty(owner, key, { value })
        }
        for (const captured of this.#binaryCaptures) {
            ProtectedExtensionBinaryBoundary.protectCapturedProperty(captured)
        }
        for (const container of this.#containers) {
            StructuredCloneAdoptionRules.freeze(container)
        }
        this.#finished.remember()
    }

    /**
     * Adopts one value of any supported type.
     * @param {unknown} value Candidate value.
     * @param {number} depth Depth a container would have.
     * @returns {unknown} Adopted value.
     */
    #adopt(value, depth) {
        if (typeof value === 'object' && value !== null) {
            StructuredCloneAdoptionRules.requireDepth(depth)
            const known = this.#seen.get(value)
            return known === undefined ? this.#object(value, depth) : known
        }
        if (typeof value === 'string') {
            StructuredCloneTextAccounting.account(value, this.#state)
        } else {
            StructuredCloneAdoptionRules.requireCloneSafe(value)
        }
        return value
    }

    /**
     * Adopts one object that this graph contains for the first time.
     * @param {object} value Container, collection, or binary value.
     * @param {number} depth Container depth.
     * @returns {unknown} Adopted container or normalized value.
     */
    #object(value, depth) {
        let array
        let extensible
        let prototype
        try {
            array = Array.isArray(value)
            extensible = Object.isExtensible(value)
            prototype = Object.getPrototypeOf(value)
        } catch {
            throw StructuredCloneAdoptionRules.uninspectable()
        }
        if (
            ArrayBuffer.isView(value) ||
            !StructuredCloneAdoptionRules.plain(array, prototype)
        ) {
            return this.#builtin(value, prototype, depth)
        }
        if (!extensible && this.#finished.keep(value, depth)) return value
        const keys = StructuredCloneAdoptionRules.ownKeys(value)
        const before = { bytes: this.#state.bytes, items: this.#state.items }
        // A closed container cannot take normalized values, so a copy does,
        // together with everything unfinished that only the closed container
        // holds.
        const copied = !extensible || this.#closed > 0
        const target = copied
            ? array
                ? new Array(value.length)
                : Object.create(prototype)
            : value
        if (copied) this.#closed += 1
        StructuredCloneAdoptionRules.reserve(this.#state, 1)
        this.#seen.set(value, target)
        if (array) {
            this.#adoptItems(value, target, keys.length, depth)
        } else {
            this.#adoptFields(value, target, keys, depth)
        }
        if (copied) this.#closed -= 1
        this.#containers.push(target)
        this.#finished.note(target, depth, before)
        return target
    }

    /**
     * Adopts every item of one dense array.
     * @param {unknown[]} source Inspected array.
     * @param {unknown[]} target Array that keeps the adopted items.
     * @param {number} keyCount Number of own keys including the length.
     * @param {number} depth Array depth.
     * @returns {void}
     */
    #adoptItems(source, target, keyCount, depth) {
        const count = source.length
        if (keyCount !== count + 1) throw StructuredCloneAdoptionRules.sparse()
        StructuredCloneAdoptionRules.reserve(this.#state, count)
        for (let index = 0; index < count; index += 1) {
            this.#adoptProperty(source, target, index, depth)
        }
    }

    /**
     * Adopts every field of one plain record.
     * @param {object} source Inspected record.
     * @param {object} target Record that keeps the adopted fields.
     * @param {PropertyKey[]} keys Own record keys.
     * @param {number} depth Record depth.
     * @returns {void}
     */
    #adoptFields(source, target, keys, depth) {
        StructuredCloneAdoptionRules.reserve(this.#state, keys.length)
        for (const key of keys) {
            StructuredCloneAdoptionRules.requireStringKey(key)
            this.#adoptProperty(source, target, key, depth)
        }
    }

    /**
     * Adopts one property of a plain container.
     * @param {object} source Inspected container.
     * @param {object} target Container that keeps the adopted value.
     * @param {string | number} key Property key.
     * @param {number} depth Container depth.
     * @returns {void}
     */
    #adoptProperty(source, target, key, depth) {
        const value =
            source === target
                ? StructuredCloneAdoptionRules.ordinaryValue(source, key)
                : StructuredCloneAdoptionRules.closedValue(source, key)
        const adopted = this.#adopt(value, depth + 1)
        if (source !== target) {
            StructuredCloneAdoptionRules.define(target, key, adopted)
        }
        if (typeof value !== 'object' || value === null) return
        if (adopted !== value) {
            if (source === target) {
                this.#replacements.push({ key, owner: source, value: adopted })
            }
        } else if (this.#binaries.has(value)) {
            this.#captureBinary(target, key)
        }
    }

    /**
     * Adopts one value that is neither a plain array nor a plain record.
     * @param {object} value Built-in candidate.
     * @param {object | null} prototype Captured prototype.
     * @param {number} depth Value depth.
     * @returns {unknown} Binary value or normalized plain data.
     */
    #builtin(value, prototype, depth) {
        const binary = BinaryDataSnapshot.describeStandard(value)
        if (binary) {
            StructuredCloneAdoptionRules.reserve(this.#state, 1)
            StructuredCloneAdoptionRules.reserveBytes(
                this.#state,
                binary.byteLength
            )
            this.#binaries.add(value)
            this.#seen.set(value, value)
            return value
        }
        const collection = StructuredCloneCollectionNormalizer.normalize(
            value,
            prototype,
            StructuredCloneAdoptionRules.ownKeys(value),
            depth,
            this.#operations
        ).next().value
        if (collection !== StructuredCloneCollectionNormalizer.notHandled) {
            return collection
        }
        // Dates become text, regular expressions one flat record.
        const captured = this.#capture(value, this.#state, depth)
        if (typeof captured === 'object') this.#containers.push(captured)
        return captured
    }

    /**
     * Adopts one collection entry for the shared collection normalizer.
     * @param {unknown} value Collection entry.
     * @param {number} depth Entry depth.
     * @returns {Generator<void, unknown, void>} Uninterrupted entry adoption.
     */
    *#adoptEntry(value, depth) {
        return this.#adopt(value, depth)
    }

    /**
     * Takes over one array that a collection was normalized into.
     * @param {unknown[]} entries Fresh array of adopted values.
     * @returns {Generator<void, void, void>} Uninterrupted registration.
     */
    *#own(entries) {
        for (let index = 0; index < entries.length; index += 1) {
            if (this.#binaries.has(entries[index])) {
                this.#captureBinary(entries, index)
            }
        }
        this.#containers.push(entries)
    }

    /**
     * Copies one binary payload before anything in the graph changes.
     * @param {object} owner Container of the binary value.
     * @param {string | number} key Property key.
     * @returns {void}
     */
    #captureBinary(owner, key) {
        this.#binaryCaptures.push(
            ProtectedExtensionBinaryBoundary.captureProperty(owner, key)
        )
    }
}

Object.freeze(StructuredCloneDirectPass.prototype)
Object.freeze(StructuredCloneDirectPass)
