import { ProtectedExtensionBinaryBoundary } from './ProtectedExtensionBinaryBoundary.mjs'
import { StructuredCloneAdoptionRules } from './StructuredCloneAdoptionRules.mjs'
import { StructuredCloneTextAccounting } from './StructuredCloneTextAccounting.mjs'

const MIN_REMEMBERED_ITEMS = 1_024
const REMEMBERED = new WeakMap()
const UNFINISHED = -1

/**
 * Finds the closed containers of one graph that can stay as they are.
 *
 * A container is finished when it is frozen and plain and holds nothing but
 * primitives, protected binary values, and further finished containers. It is
 * kept instead of copied, so it remains the same object wherever the graph
 * refers to it. That only holds when the decision depends on the container
 * and its content alone, and neither on its size nor on the way to it.
 */
export class StructuredCloneFinishedContainers {
    #estimated = false
    #exact
    #found = []
    #places = new Map()
    #seen
    #state
    #undecided = []
    #unfinished = new Set()

    /**
     * Creates the search for one adoption pass.
     * @param {Record<string, any>} state Candidate accounting state of the pass.
     * @param {boolean} exact Whether every container is counted anew.
     */
    constructor(state, exact) {
        this.#exact = exact
        this.#seen = state.seen
        this.#state = state
    }

    /**
     * Returns whether remembered sizes are part of the accounted work. They
     * can count a container twice that the graph also holds in another place.
     * @returns {boolean} Whether the accounted work is an estimate.
     */
    get estimated() {
        return this.#estimated
    }

    /**
     * Notes one container of the pass whose size is worth remembering.
     * @param {object} container Container that is finished after the pass.
     * @param {number} depth Container depth.
     * @param {{ bytes: number, items: number }} before Accounted work before the container.
     * @returns {void}
     */
    note(container, depth, before) {
        const items = this.#state.items - before.items
        if (items < MIN_REMEMBERED_ITEMS) return
        const bytes = this.#state.bytes - before.bytes
        this.#found.push({ container, known: { bytes, depth, items } })
    }

    /**
     * Remembers the noted containers, so that later passes keep them without
     * another look at their content.
     * @returns {void}
     */
    remember() {
        for (const { container, known } of this.#found) {
            REMEMBERED.set(container, known)
        }
    }

    /**
     * Keeps one closed container if it is finished.
     * @param {object} container Closed container that is not adopted yet.
     * @param {number} depth Container depth.
     * @returns {boolean} Whether the container stays as it is.
     */
    keep(container, depth) {
        if (this.#unfinished.has(container)) return false
        if (this.#inspect(container, depth) !== UNFINISHED) return true
        // Everything that is still undecided leads to the failure.
        for (const { container: unfinished } of this.#undecided) {
            this.#unfinished.add(unfinished)
        }
        this.#undecided = []
        this.#places.clear()
        return false
    }

    /**
     * Inspects one container and everything below it. A container that leads
     * back to an undecided one is decided together with it, so every
     * container is inspected at most once, also in a cyclic graph.
     * @param {object} container Container candidate.
     * @param {number} depth Container depth.
     * @returns {number} First place among the undecided containers that the container leads back to, or the mark for an unfinished one.
     */
    #inspect(container, depth) {
        StructuredCloneAdoptionRules.requireDepth(depth)
        const place = this.#undecided.length
        const known = this.#exact ? undefined : REMEMBERED.get(container)
        // Deeper than before, the content could exceed the supported nesting.
        if (known !== undefined && depth <= known.depth) {
            this.#estimated = true
            this.#adopt({ ...known, container })
            return place
        }
        if (!StructuredCloneFinishedContainers.#isFrozen(container)) {
            return UNFINISHED
        }
        const array = Array.isArray(container)
        const keys = StructuredCloneAdoptionRules.ownKeys(container)
        const count = array ? container.length : keys.length
        if (array && keys.length !== count + 1) {
            throw StructuredCloneAdoptionRules.sparse()
        }
        const before = { bytes: this.#state.bytes, items: this.#state.items }
        const { label, maxBytes } = this.#state
        const entry = { bytes: 0, container, items: 1 + count, label, maxBytes }
        let first = place
        this.#undecided.push(entry)
        this.#places.set(container, place)
        for (let index = 0; index < count; index += 1) {
            const child = StructuredCloneFinishedContainers.#child(
                entry,
                array ? index : keys[index]
            )
            if (child === null) continue
            const reached = this.#reach(child, depth + 1)
            if (reached === UNFINISHED) return UNFINISHED
            if (reached < first) first = reached
        }
        if (first === place) {
            while (this.#undecided.length > place) {
                const finished = this.#undecided.pop()
                this.#places.delete(finished.container)
                this.#adopt(finished)
            }
            this.note(container, depth, before)
        }
        return first
    }

    /**
     * Follows one property to a further object.
     * @param {object} child Property value.
     * @param {number} depth Depth the object has as a container.
     * @returns {number} First undecided place it leads back to, or the mark for an unfinished one.
     */
    #reach(child, depth) {
        if (!StructuredCloneFinishedContainers.#isPlain(child)) {
            return UNFINISHED
        }
        const adopted = this.#seen.get(child)
        if (adopted !== undefined) {
            return adopted === child ? this.#undecided.length : UNFINISHED
        }
        const place = this.#places.get(child)
        if (place !== undefined) return place
        return this.#unfinished.has(child)
            ? UNFINISHED
            : this.#inspect(child, depth)
    }

    /**
     * Adopts one finished container as it is.
     * @param {{ bytes: number, container: object, items: number }} finished Container with its accounted work.
     * @returns {void}
     */
    #adopt({ bytes, container, items }) {
        StructuredCloneAdoptionRules.reserve(this.#state, items)
        StructuredCloneAdoptionRules.reserveBytes(this.#state, bytes)
        this.#seen.set(container, container)
    }

    /**
     * Accounts one property and returns the object that it leads to.
     * @param {{ bytes: number, container: object, items: number, label: string, maxBytes: number }} entry Inspected container.
     * @param {PropertyKey} key Property key.
     * @returns {object | null} Object below the property, or null for finished data.
     */
    static #child(entry, key) {
        if (typeof key !== 'number') {
            StructuredCloneAdoptionRules.requireStringKey(key)
        }
        const descriptor = StructuredCloneAdoptionRules.descriptor(
            entry.container,
            key
        )
        const byteLength =
            ProtectedExtensionBinaryBoundary.byteLength(descriptor)
        if (byteLength !== null) {
            entry.items += 1
            entry.bytes += byteLength
            return null
        }
        StructuredCloneAdoptionRules.requireData(descriptor)
        const { value } = descriptor
        if (typeof value === 'object') return value
        if (typeof value === 'string') {
            StructuredCloneTextAccounting.account(value, entry)
        } else {
            StructuredCloneAdoptionRules.requireCloneSafe(value)
        }
        return null
    }

    /**
     * Returns whether nothing about a container itself can change.
     * @param {object} container Container candidate.
     * @returns {boolean} Whether the container is frozen.
     */
    static #isFrozen(container) {
        try {
            return Object.isFrozen(container)
        } catch {
            throw StructuredCloneAdoptionRules.uninspectable()
        }
    }

    /**
     * Returns whether an object is a plain array or a plain record.
     * @param {object} value Object below a closed container.
     * @returns {boolean} Whether the object needs no normalization.
     */
    static #isPlain(value) {
        let array
        try {
            array = Array.isArray(value)
        } catch {
            throw StructuredCloneAdoptionRules.uninspectable()
        }
        return (
            !ArrayBuffer.isView(value) &&
            StructuredCloneAdoptionRules.plain(
                array,
                StructuredCloneAdoptionRules.prototypeOf(value)
            )
        )
    }
}

Object.freeze(StructuredCloneFinishedContainers.prototype)
Object.freeze(StructuredCloneFinishedContainers)
