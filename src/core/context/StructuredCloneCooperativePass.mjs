import { BinaryDataSnapshot } from './BinaryDataSnapshot.mjs'
import { ProtectedExtensionBinaryBoundary } from './ProtectedExtensionBinaryBoundary.mjs'
import { StructuredCloneAdoptionRules } from './StructuredCloneAdoptionRules.mjs'
import { StructuredCloneCollectionNormalizer } from './StructuredCloneCollectionNormalizer.mjs'
import { StructuredCloneTextAccounting } from './StructuredCloneTextAccounting.mjs'

const MAX_SLICE_WORK = 2_048
const NO_VALUE = Symbol('NoValue')

/**
 * Adopts one exclusively owned structured-clone graph in bounded slices.
 *
 * Foreign code may run in every pause. Records keep their identity, so they
 * are closed for new properties when they are acquired. After the first pause
 * that follows their completion they are compared with what was read from them
 * and frozen, so only the records of one slice wait at any time. Arrays are
 * copied, which drops hidden properties and leaves nothing to compare.
 */
export class StructuredCloneCooperativePass {
    #binaries = new Set()
    #capture
    #closed = 0
    #completed = []
    #operations
    #seen
    #state
    #unhandled = NO_VALUE
    #work = 0

    /**
     * Creates one pass over isolated candidate accounting state.
     * @param {Record<string, any>} state Candidate accounting state.
     * @param {(value: unknown, state: Record<string, any>, depth: number) => unknown} capture Fallback for dates and regular expressions.
     */
    constructor(state, capture) {
        this.#capture = capture
        this.#seen = state.seen
        this.#state = state
        this.#operations = {
            adopt: (child, depth) => this.#adopt(child, depth),
            checkpoint: () => this.#checkpoint(1),
            own: (entries) => this.#own(entries),
            remember: (source, result) => this.#seen.set(source, result),
            reserve: (count) =>
                StructuredCloneAdoptionRules.reserve(this.#state, count)
        }
    }

    /**
     * Validates, normalizes, and deeply freezes one graph.
     * @param {unknown} root Structured-clone graph root.
     * @returns {Generator<void, unknown, void>} Bounded-work adoption.
     */
    *run(root) {
        const adopted = yield* this.#adopt(root, 0)
        this.#lockCompleted()
        return adopted
    }

    /**
     * Adopts one value that is not a property of a plain container.
     * @param {unknown} value Graph root or collection entry.
     * @param {number} depth Depth a container would have.
     * @returns {Generator<void, unknown, void>} Bounded-work adoption.
     */
    *#adopt(value, depth) {
        const frames = []
        let adopted = this.#enter(value, depth, frames)
        if (adopted === NO_VALUE) adopted = yield* this.#handle(value, depth)
        while (frames.length > 0) {
            this.#advance(frames)
            const unhandled = this.#unhandled
            if (unhandled !== NO_VALUE) {
                const frame = frames.at(-1)
                this.#unhandled = NO_VALUE
                yield* this.#keepHandled(
                    frame,
                    unhandled,
                    yield* this.#handle(unhandled, frame.depth + 1)
                )
            }
            yield* this.#checkpoint(0)
        }
        return adopted
    }

    /**
     * Adopts properties until the slice is used up, the graph is complete, or
     * a value needs more than one step.
     * @param {object[]} frames Open containers, innermost last.
     * @returns {void}
     */
    #advance(frames) {
        let frame = frames.at(-1)
        while (this.#work < MAX_SLICE_WORK) {
            if (frame.index === frame.count) {
                this.#close(frame)
                frames.pop()
                if (frames.length === 0) return
                frame = frames.at(-1)
                continue
            }
            const key = StructuredCloneCooperativePass.#key(frame)
            const value = frame.closed
                ? StructuredCloneAdoptionRules.closedValue(frame.source, key)
                : StructuredCloneAdoptionRules.ordinaryValue(frame.source, key)
            const adopted = this.#enter(value, frame.depth + 1, frames)
            if (adopted === NO_VALUE) {
                this.#unhandled = value
                return
            }
            StructuredCloneCooperativePass.#keep(frame, key, value, adopted)
            this.#work += 1
            frame = frames.at(-1)
        }
    }

    /**
     * Adopts one value that fits into a single step and opens containers.
     * @param {unknown} value Candidate value.
     * @param {number} depth Depth a container has.
     * @param {object[]} frames Open containers, innermost last.
     * @returns {unknown} Adopted value or the sentinel for other values.
     */
    #enter(value, depth, frames) {
        if (typeof value === 'object' && value !== null) {
            StructuredCloneAdoptionRules.requireDepth(depth)
            const known = this.#seen.get(value)
            if (known !== undefined) {
                return this.#binaries.has(value) ? NO_VALUE : known
            }
            const frame = this.#open(value, depth)
            if (frame === null) return NO_VALUE
            frames.push(frame)
            return frame.target
        }
        if (typeof value === 'string') {
            if (!StructuredCloneTextAccounting.isShort(value)) return NO_VALUE
            StructuredCloneTextAccounting.account(value, this.#state)
            return value
        }
        StructuredCloneAdoptionRules.requireCloneSafe(value)
        return value
    }

    /**
     * Acquires one plain container.
     * @param {object} source Container candidate.
     * @param {number} depth Container depth.
     * @returns {object | null} Open container or null for built-in values.
     */
    #open(source, depth) {
        let array
        let closed
        let prototype
        try {
            array = Array.isArray(source)
            closed = this.#closed > 0 || !Object.isExtensible(source)
            prototype = Object.getPrototypeOf(source)
        } catch {
            throw StructuredCloneAdoptionRules.uninspectable()
        }
        if (
            ArrayBuffer.isView(source) ||
            !StructuredCloneAdoptionRules.plain(array, prototype)
        ) {
            return null
        }
        const keys = array ? null : StructuredCloneAdoptionRules.ownKeys(source)
        const count = array ? source.length : keys.length
        if (array && Object.keys(source).length !== count) {
            throw StructuredCloneAdoptionRules.sparse()
        }
        StructuredCloneAdoptionRules.reserve(this.#state, 1 + count)
        const target = array
            ? new Array(count)
            : closed
              ? Object.create(prototype)
              : source
        if (closed) this.#closed += 1
        if (target === source) {
            StructuredCloneAdoptionRules.preventExtensions(source)
        }
        this.#seen.set(source, target)
        return {
            binaries: null,
            closed,
            count,
            depth,
            index: 0,
            keys,
            replacements: null,
            source,
            target,
            values: target === source ? new Array(count) : null
        }
    }

    /**
     * Completes one container whose properties are all adopted.
     * @param {object} frame Complete container.
     * @returns {void}
     */
    #close(frame) {
        if (frame.closed) this.#closed -= 1
        if (frame.target === frame.source) {
            this.#completed.push(frame)
            return
        }
        // Nobody else knows the copy, so it can be locked at once.
        StructuredCloneCooperativePass.#protect(frame.binaries)
        StructuredCloneAdoptionRules.freeze(frame.target)
    }

    /**
     * Adopts one long text, binary value, collection, or other built-in.
     * @param {unknown} value Value that needs more than one step.
     * @param {number} depth Value depth.
     * @returns {Generator<void, unknown, void>} Bounded-work adoption.
     */
    *#handle(value, depth) {
        if (typeof value === 'string') {
            yield* StructuredCloneTextAccounting.reserve(value, this.#state, {
                checkpoint: () => this.#checkpoint(MAX_SLICE_WORK),
                reserve: (count) =>
                    StructuredCloneAdoptionRules.reserveBytes(
                        this.#state,
                        count
                    )
            })
            return value
        }
        if (this.#binaries.has(value)) return value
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
        const collection = yield* StructuredCloneCollectionNormalizer.normalize(
            value,
            StructuredCloneAdoptionRules.prototypeOf(value),
            StructuredCloneAdoptionRules.ownKeys(value),
            depth,
            this.#operations
        )
        if (collection !== StructuredCloneCollectionNormalizer.notHandled) {
            return collection
        }
        // Dates become text, regular expressions one flat record.
        const captured = this.#capture(value, this.#state, depth)
        if (typeof captured === 'object') {
            StructuredCloneAdoptionRules.freeze(captured)
        }
        return captured
    }

    /**
     * Stores one value that took more than one step.
     * @param {object} frame Open container.
     * @param {unknown} value Original value.
     * @param {unknown} adopted Adopted value.
     * @returns {Generator<void, void, void>} Bounded binary copy.
     */
    *#keepHandled(frame, value, adopted) {
        const key = StructuredCloneCooperativePass.#key(frame)
        StructuredCloneCooperativePass.#keep(frame, key, value, adopted)
        this.#work += 1
        if (!this.#binaries.has(adopted)) return
        frame.binaries ||= []
        frame.binaries.push(yield* this.#copyBinary(frame.target, key))
    }

    /**
     * Takes over one array that a collection was normalized into.
     * @param {unknown[]} entries Fresh array of adopted values.
     * @returns {Generator<void, void, void>} Bounded binary copies.
     */
    *#own(entries) {
        const binaries = []
        if (this.#binaries.size > 0) {
            for (let index = 0; index < entries.length; index += 1) {
                if (this.#binaries.has(entries[index])) {
                    binaries.push(yield* this.#copyBinary(entries, index))
                }
            }
        }
        StructuredCloneCooperativePass.#protect(binaries)
        StructuredCloneAdoptionRules.freeze(entries)
    }

    /**
     * Copies one binary property in bounded byte ranges.
     * @param {object} owner Container of the binary value.
     * @param {string | number} key Property key.
     * @returns {Generator<void, object, void>} Completed binary capture.
     */
    *#copyBinary(owner, key) {
        const capture = ProtectedExtensionBinaryBoundary.beginPropertyCapture(
            owner,
            key
        )
        while (
            !ProtectedExtensionBinaryBoundary.copyPropertyCaptureChunk(capture)
        ) {
            yield* this.#checkpoint(MAX_SLICE_WORK)
        }
        yield* this.#checkpoint(MAX_SLICE_WORK)
        return ProtectedExtensionBinaryBoundary.finishPropertyCapture(capture)
    }

    /**
     * Pauses once the current slice is used up.
     * @param {number} units Additional work units.
     * @returns {Generator<void, void, void>} Optional scheduling boundary.
     */
    *#checkpoint(units) {
        this.#work += units
        if (this.#work < MAX_SLICE_WORK) return
        this.#work = 0
        yield undefined
        this.#lockCompleted()
    }

    /**
     * Locks every record that was completed before the last pause.
     * @returns {void}
     */
    #lockCompleted() {
        for (const record of this.#completed) {
            StructuredCloneCooperativePass.#lock(record)
            this.#work += record.count + 1
        }
        this.#completed = []
    }

    /**
     * Returns the next key of one open container.
     * @param {object} frame Open container.
     * @returns {string | number} Property key.
     */
    static #key(frame) {
        if (frame.keys === null) return frame.index
        const key = frame.keys[frame.index]
        StructuredCloneAdoptionRules.requireStringKey(key)
        return key
    }

    /**
     * Stores one adopted value and moves on to the next property.
     * @param {object} frame Open container.
     * @param {string | number} key Property key.
     * @param {unknown} value Original value.
     * @param {unknown} adopted Adopted value.
     * @returns {void}
     */
    static #keep(frame, key, value, adopted) {
        if (frame.values === null) {
            StructuredCloneAdoptionRules.define(frame.target, key, adopted)
        } else {
            frame.values[frame.index] = value
            if (typeof value === 'object' && adopted !== value) {
                frame.replacements ||= []
                frame.replacements.push({ index: frame.index, value: adopted })
            }
        }
        frame.index += 1
    }

    /**
     * Freezes one record that still holds exactly what was read from it. It
     * was closed for new properties, so only its values can have changed.
     * @param {object} frame Complete record.
     * @returns {void}
     */
    static #lock(frame) {
        const { binaries, count, keys, replacements, source, values } = frame
        for (let index = 0; index < count; index += 1) {
            if (
                !StructuredCloneCooperativePass.#holds(
                    source,
                    keys[index],
                    values[index]
                )
            ) {
                throw StructuredCloneCooperativePass.#changed()
            }
        }
        if (replacements !== null) {
            for (const { index, value } of replacements) {
                Object.defineProperty(source, keys[index], { value })
            }
        }
        StructuredCloneCooperativePass.#protect(binaries)
        StructuredCloneAdoptionRules.freeze(source)
    }

    /**
     * Returns whether a record still holds one ordinary property value.
     * @param {object} source Acquired record.
     * @param {string} key Property key.
     * @param {unknown} value Value read before.
     * @returns {boolean} Whether nothing about the property has changed.
     */
    static #holds(source, key, value) {
        let descriptor
        try {
            descriptor = Object.getOwnPropertyDescriptor(source, key)
        } catch {
            return false
        }
        return (
            descriptor !== undefined &&
            'value' in descriptor &&
            Object.is(descriptor.value, value) &&
            descriptor.configurable === true &&
            descriptor.enumerable === true &&
            descriptor.writable === true
        )
    }

    /**
     * Installs the protected getters of completely copied binary values.
     * @param {object[] | null} binaries Completed binary captures.
     * @returns {void}
     */
    static #protect(binaries) {
        if (binaries === null) return
        for (const captured of binaries) {
            ProtectedExtensionBinaryBoundary.protectCapturedProperty(captured)
        }
    }

    /**
     * Creates the failure for records that changed while they were acquired.
     * @returns {TypeError} Normalized failure.
     */
    static #changed() {
        return new TypeError('Canonical asset source changed during adoption.')
    }
}

Object.freeze(StructuredCloneCooperativePass.prototype)
Object.freeze(StructuredCloneCooperativePass)
