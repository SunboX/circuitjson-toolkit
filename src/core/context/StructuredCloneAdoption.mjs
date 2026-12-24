import { StructuredCloneCooperativePass } from './StructuredCloneCooperativePass.mjs'
import { StructuredCloneDirectPass } from './StructuredCloneDirectPass.mjs'
import { StructuredCloneReceivedPass } from './StructuredCloneReceivedPass.mjs'

/**
 * Adopts structured-clone graphs at once or in bounded async slices.
 */
export class StructuredCloneAdoption {
    /**
     * Adopts and seals a graph without giving up control.
     * @param {unknown} value Structured-clone graph root.
     * @param {Record<string, any>} state Shared capture state.
     * @param {(value: unknown, state: Record<string, any>, depth: number) => unknown} capture Fallback for dates and regular expressions.
     * @returns {unknown} Adopted and sealed graph.
     */
    static adoptAndSeal(value, state, capture) {
        StructuredCloneAdoption.#requireInputs(state, capture)
        let candidate = StructuredCloneAdoption.#candidateState(state)
        let pass = new StructuredCloneDirectPass(candidate, capture)
        let adopted
        try {
            adopted = pass.inspect(value)
        } catch (error) {
            // An estimate may be too high, so only a complete count rejects.
            if (!pass.estimated) throw error
            candidate = StructuredCloneAdoption.#candidateState(state)
            pass = new StructuredCloneDirectPass(candidate, capture, true)
            adopted = pass.inspect(value)
        }
        pass.seal()
        StructuredCloneAdoption.#commitState(state, candidate)
        return adopted
    }

    /**
     * Adopts and seals a graph while yielding between bounded work slices.
     * @param {unknown} value Structured-clone graph root.
     * @param {Record<string, any>} state Shared capture state.
     * @param {(value: unknown, state: Record<string, any>, depth: number) => unknown} capture Fallback for dates and regular expressions.
     * @param {() => Promise<void> | void} yieldControl Host scheduler.
     * @returns {Promise<unknown>} Adopted and sealed graph.
     */
    static async adoptAndSealAsync(value, state, capture, yieldControl) {
        StructuredCloneAdoption.#requireInputs(state, capture)
        if (typeof yieldControl !== 'function') {
            throw new TypeError(
                'Structured-clone yield control must be a function.'
            )
        }
        const candidate = StructuredCloneAdoption.#candidateState(state)
        const adopted = await StructuredCloneAdoption.#complete(
            new StructuredCloneCooperativePass(candidate, capture).run(value),
            yieldControl
        )
        StructuredCloneAdoption.#commitState(state, candidate)
        return adopted
    }

    /**
     * Seals the graph of a received message in place while yielding between
     * bounded work slices.
     * @param {unknown} value Graph root that its sender has validated.
     * @param {() => Promise<void> | void} yieldControl Host scheduler.
     * @param {{ allowsBinary?: boolean }} [options] Whether the graph may hold binary values, which it may by default.
     * @returns {Promise<boolean>} Whether the graph is sealed. Otherwise it needs a complete adoption.
     */
    static async sealReceivedAsync(value, yieldControl, options) {
        return StructuredCloneAdoption.#complete(
            new StructuredCloneReceivedPass(options).run(value),
            yieldControl
        )
    }

    /**
     * Runs one pass to its end and yields after each of its slices.
     * @template T
     * @param {Generator<void, T, void>} work Pass in bounded slices.
     * @param {() => Promise<void> | void} yieldControl Host scheduler.
     * @returns {Promise<T>} Result of the pass.
     */
    static async #complete(work, yieldControl) {
        let paused = false
        let step = work.next()
        while (!step.done) {
            paused = true
            await yieldControl()
            step = work.next()
        }
        if (paused) await yieldControl()
        return step.value
    }

    /**
     * Validates shared state and the private fallback capture callback.
     * @param {Record<string, any>} state Shared capture state.
     * @param {unknown} capture Capture callback.
     * @returns {void}
     */
    static #requireInputs(state, capture) {
        if (
            !(state?.seen instanceof Map) ||
            !(state?.accounted instanceof Set) ||
            !Number.isSafeInteger(state.bytes) ||
            !Number.isSafeInteger(state.items) ||
            !Number.isSafeInteger(state.maxBytes) ||
            !Number.isSafeInteger(state.maxItems) ||
            typeof state.label !== 'string' ||
            typeof state.preserveBinary !== 'boolean' ||
            state.standardBuiltins !== true ||
            typeof capture !== 'function'
        ) {
            throw new TypeError(
                'Structured-clone adoption requires a proven capture state.'
            )
        }
    }

    /**
     * Copies mutable accounting collections for atomic state publication.
     * @param {Record<string, any>} state Shared capture state.
     * @returns {Record<string, any>} Candidate state.
     */
    static #candidateState(state) {
        return {
            ...state,
            accounted: new Set(state.accounted),
            seen: new Map(state.seen)
        }
    }

    /**
     * Publishes successful candidate accounting into the shared state.
     * @param {Record<string, any>} state Shared state.
     * @param {Record<string, any>} candidate Candidate state.
     * @returns {void}
     */
    static #commitState(state, candidate) {
        state.accounted = candidate.accounted
        state.bytes = candidate.bytes
        state.items = candidate.items
        state.seen = candidate.seen
    }
}

Object.freeze(StructuredCloneAdoption.prototype)
Object.freeze(StructuredCloneAdoption)
