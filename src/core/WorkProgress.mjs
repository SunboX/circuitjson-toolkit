// More than any list or text can hold. As a small whole number it keeps the
// comparison in a loop cheap, which `Infinity` would not.
const NEVER = 0x3fffffff

/**
 * Follows the work on a document without a parameter in every function on the
 * way. A loader names who follows, and everything that runs until its work is
 * over can say how far it is. Without a follower all of this does nothing.
 *
 * The work is cut into parts, one after the other and one in the other. A part
 * takes a share of the time of the part around it.
 */
export class WorkProgress {
    /** @type {{ part: Function, at: Function, count: Function } | null} */
    static #follower = null

    /**
     * Runs work that somebody follows.
     * @template T
     * @param {{ part: (share: number, work: () => unknown, phase?: string) => unknown, at: (completed: number, total: number) => number, count: (completed: number, total: number) => number } | null} follower Who follows, or null for work that nobody shall follow, such as a function of the caller.
     * @param {() => T} work Work without a pause.
     * @returns {T} Result of the work.
     */
    static during(follower, work) {
        const outer = WorkProgress.#follower
        WorkProgress.#follower = follower
        try {
            return work()
        } finally {
            WorkProgress.#follower = outer
        }
    }

    /**
     * Runs the next part of the work.
     * @template T
     * @param {number} share Share of the time that the part around it takes, from 0 to 1.
     * @param {() => T} work Work without a pause.
     * @param {string} [phase] Name of a step that a visitor is told about.
     * @returns {T} Result of the work.
     */
    static part(share, work, phase) {
        const follower = WorkProgress.#follower

        return follower ? follower.part(share, work, phase) : work()
    }

    /**
     * Tells how far the running part is, for loops whose numbers say nothing to
     * a visitor, such as the characters of a file.
     * @param {number} completed Work that is done.
     * @param {number} total All work of the part.
     * @returns {number} Amount of work at which to ask again.
     */
    static at(completed, total) {
        const follower = WorkProgress.#follower

        return follower ? follower.at(completed, total) : NEVER
    }

    /**
     * Tells how many objects of the running part are done. A visitor gets to
     * see these numbers.
     * @param {number} completed Objects that are done.
     * @param {number} total All objects of the part.
     * @returns {number} Number of objects at which to ask again.
     */
    static count(completed, total) {
        const follower = WorkProgress.#follower

        return follower ? follower.count(completed, total) : NEVER
    }
}

Object.freeze(WorkProgress.prototype)
Object.freeze(WorkProgress)
