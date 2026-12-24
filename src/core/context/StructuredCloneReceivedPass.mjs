import { BinaryDataSnapshot } from './BinaryDataSnapshot.mjs'
import { ProtectedExtensionBinaryBoundary } from './ProtectedExtensionBinaryBoundary.mjs'
import { StructuredCloneAdoptionRules } from './StructuredCloneAdoptionRules.mjs'

const MAX_SLICE_WORK = 2_048

/**
 * Seals the graph of a received message in place.
 *
 * Its sender has validated it as a document result, the platform has just
 * built it, and only its receiver holds it. So it consists of ordinary data
 * properties, and nothing in it changes in a pause. Values are therefore read
 * directly.
 *
 * A container stays as it is until everything below it is sealed. So a frozen
 * container never leads to an open one, not even when a pass stops early, and
 * documents of one message can share parts.
 */
export class StructuredCloneReceivedPass {
    #allowsBinary
    #binaryKeys = null
    #open = []
    #pending = []
    #work = 0

    /**
     * Prepares one pass.
     * @param {{ allowsBinary?: boolean }} [options] Whether the graph may hold binary values, which it may by default. A CircuitJSON model has none.
     */
    constructor({ allowsBinary = true } = {}) {
        this.#allowsBinary = allowsBinary
    }

    /**
     * Seals one graph of plain data and binary values. It stops at the first
     * value of another kind, which only a complete adoption can normalize.
     * @param {unknown} root Graph root.
     * @returns {Generator<void, boolean, void>} Bounded-work pass that tells whether the graph is sealed.
     */
    *run(root) {
        if (!root || typeof root !== 'object') return false
        if (!StructuredCloneReceivedPass.#isPlain(root)) return false
        this.#pending.push(root)
        while (this.#pending.length > 0) {
            if (!this.#enter(this.#pending.pop()) || !this.#sealCompleted()) {
                return false
            }
            if (this.#work < MAX_SLICE_WORK) continue
            this.#work = 0
            yield undefined
        }
        return true
    }

    /**
     * Visits one container and remembers the containers in it. Without any it
     * is sealed at once, otherwise it waits for them.
     * @param {object} container Plain array or record.
     * @returns {boolean} Whether all of its values are known.
     */
    #enter(container) {
        if (!Object.isExtensible(container)) return Object.isFrozen(container)
        const rest = this.#pending.length
        this.#binaryKeys = null
        const known = Array.isArray(container)
            ? this.#visitItems(container)
            : this.#visitFields(container)
        if (!known) return false
        const binaryKeys = this.#binaryKeys
        if (this.#pending.length === rest) {
            return StructuredCloneReceivedPass.#seal(container, binaryKeys)
        }
        this.#open.push({ binaryKeys, container, rest })
        // A graph that contains itself would get deeper and deeper.
        return StructuredCloneAdoptionRules.allowsDepth(this.#open.length)
    }

    /**
     * Seals the containers whose contents are sealed by now, innermost first.
     * @returns {boolean} Whether all of them could be sealed.
     */
    #sealCompleted() {
        while (this.#open.length > 0) {
            const { binaryKeys, container, rest } = this.#open.at(-1)
            if (this.#pending.length > rest) return true
            this.#open.pop()
            if (!StructuredCloneReceivedPass.#seal(container, binaryKeys)) {
                return false
            }
        }
        return true
    }

    /**
     * Visits every item of an array.
     * @param {unknown[]} items Received array.
     * @returns {boolean} Whether all items are known, and there is nothing else.
     */
    #visitItems(items) {
        const count = items.length
        if (Object.keys(items).length !== count) return false
        for (let index = 0; index < count; index += 1) {
            const value = items[index]
            if (typeof value === 'object') {
                if (value && !this.#visit(index, value)) return false
            } else if (value === undefined && !(index in items)) {
                return false
            }
        }
        this.#work += count + 1
        return true
    }

    /**
     * Visits every field of a record.
     * @param {Record<string, unknown>} record Received record.
     * @returns {boolean} Whether all fields are known.
     */
    #visitFields(record) {
        let count = 0
        for (const key in record) {
            const value = record[key]
            if (typeof value === 'object') {
                if (value && !this.#visit(key, value)) return false
            }
            count += 1
        }
        this.#work += 2 * count + 1
        return true
    }

    /**
     * Remembers one container, or the key of one binary value.
     * @param {string | number} key Property key.
     * @param {object} value Object in the visited container.
     * @returns {boolean} Whether the value is known.
     */
    #visit(key, value) {
        if (StructuredCloneReceivedPass.#isPlain(value)) {
            this.#pending.push(value)
            return true
        }
        if (!this.#allowsBinary) return false
        const binary = BinaryDataSnapshot.describeStandard(value)
        // The sender can still write to shared memory, so it has to be copied.
        if (!binary || !(binary.buffer instanceof ArrayBuffer)) return false
        this.#binaryKeys ||= []
        this.#binaryKeys.push(key)
        this.#work += 1
        return true
    }

    /**
     * Protects the binary values of one container and freezes it. Another
     * pass may have done so in a pause when documents share the container.
     * @param {object} container Container without open contents.
     * @param {(string | number)[] | null} binaryKeys Keys of its binary values.
     * @returns {boolean} Whether the container is sealed.
     */
    static #seal(container, binaryKeys) {
        if (!Object.isExtensible(container)) return Object.isFrozen(container)
        if (binaryKeys !== null) {
            for (const key of binaryKeys) {
                ProtectedExtensionBinaryBoundary.protectOwnedProperty(
                    container,
                    key
                )
            }
        }
        StructuredCloneAdoptionRules.freeze(container)
        return true
    }

    /**
     * Returns whether a value is a plain array or a plain record.
     * @param {object} value Received object.
     * @returns {boolean} Whether its values can be visited.
     */
    static #isPlain(value) {
        return StructuredCloneAdoptionRules.plain(
            Array.isArray(value),
            Object.getPrototypeOf(value)
        )
    }
}

Object.freeze(StructuredCloneReceivedPass.prototype)
Object.freeze(StructuredCloneReceivedPass)
