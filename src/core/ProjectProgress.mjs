import { ToolkitProgress } from './contracts/ToolkitProgress.mjs'
import { WorkProgress } from './WorkProgress.mjs'

/** Milliseconds between two rows about the same step. */
const PAUSE = 50

/**
 * Rows that may follow each other at once. They name the steps of a document
 * when they begin, while a project of many small documents soon falls back to
 * one row per pause.
 */
const RESERVE = 16

/** Places of a loop at which the clock is read, at most. */
const STOPS = 256

/**
 * Tells how far a project is loaded, also within a document. Documents, steps,
 * and loops count with the time that they usually take, so the share of the
 * work that is done is the share of the loading time that is over.
 */
export class ProjectProgress {
    /** @type {string[]} */
    #names

    /** @type {((row: Record<string, any>) => void) | undefined} */
    #onProgress

    /** @type {number[]} Work before each document and before the rest. */
    #starts = [0]

    #total = 0

    /** Number of the documents that are done. */
    #completed = 0

    /** @type {string | undefined} Name that the rows state. */
    #name

    #phase = ''

    /** Work that the running part begins and ends with. */
    #start = 0

    #end = 0

    #position = 0

    #lastRow = 0

    #reserve = RESERVE

    /** @type {{ cause: unknown } | null} Error of the listener. */
    #failure = null

    /**
     * Prepares the progress of a project.
     * @param {{ name: string, duration: number }[]} documents Documents in the order in which they are read, with the milliseconds that each one usually takes.
     * @param {(row: Record<string, any>) => void} [onProgress] Gets the rows. Without it nothing is followed.
     * @param {number} [rest] Milliseconds that the work after the last document usually takes.
     */
    constructor(documents, onProgress, rest = 0) {
        this.#names = documents.map(({ name }) => name)
        this.#onProgress = onProgress
        for (const { duration } of documents) {
            this.#starts.push(this.#starts.at(-1) + duration)
        }
        this.#total = this.#starts.at(-1) + rest
    }

    /**
     * Returns how much of the work is done, for rows that the loader writes.
     * @returns {{ completed: number, stepEnd: number, total: number } | undefined} Nothing when nobody follows.
     */
    get work() {
        if (!this.#onProgress) return undefined

        const completed = Math.min(this.#position, this.#total)

        return {
            completed,
            stepEnd: Math.min(Math.max(this.#end, completed), this.#total),
            total: this.#total
        }
    }

    /**
     * Runs the work on one document.
     * @template T
     * @param {number} index Place of the document.
     * @param {() => T} work Work without a pause.
     * @returns {T} Result of the work.
     */
    read(index, work) {
        return this.#follow(index, this.#names[index], work)
    }

    /**
     * Runs the work after the last document.
     * @template T
     * @param {() => T} work Work without a pause.
     * @param {string} [name] Name of what is made of the documents.
     * @returns {T} Result of the work.
     */
    finish(work, name) {
        return this.#follow(this.#names.length, name, work)
    }

    /**
     * Runs work within its place in the project.
     * @template T
     * @param {number} index Number of the documents that are done.
     * @param {string | undefined} name Name that the rows state.
     * @param {() => T} work Work without a pause.
     * @returns {T} Result of the work.
     */
    #follow(index, name, work) {
        if (!this.#onProgress) return WorkProgress.during(null, work)

        const end = this.#starts[index + 1] ?? this.#total
        this.#completed = index
        this.#name = name
        this.#phase = ''
        this.#position = this.#start = this.#starts[index]
        this.#end = end
        let result
        try {
            result = WorkProgress.during(this, work)
        } finally {
            this.#position = this.#start = this.#end = end
        }
        if (this.#failure) throw this.#failure.cause

        return result
    }

    /**
     * Runs the next part of the running work.
     * @template T
     * @param {number} share Share of the time of the part around it.
     * @param {() => T} work Work without a pause.
     * @param {string} [phase] Name of a step.
     * @returns {T} Result of the work.
     */
    part(share, work, phase) {
        const start = this.#start
        const end = this.#end
        const partEnd = Math.min(end, this.#position + share * (end - start))
        this.#start = this.#position
        this.#end = partEnd
        if (phase) {
            this.#phase = phase
            if (this.#mayFollowAtOnce()) this.#report()
        }
        let result
        try {
            result = work()
        } finally {
            this.#start = start
            this.#end = end
            this.#position = Math.max(this.#position, partEnd)
        }
        if (this.#isDue()) this.#report()

        return result
    }

    /**
     * Notes how far the running part is.
     * @param {number} completed Work that is done.
     * @param {number} total All work of the part.
     * @returns {number} Amount of work at which to ask again.
     */
    at(completed, total) {
        this.#move(completed, total)
        if (this.#isDue()) this.#report()

        return ProjectProgress.#next(completed, total)
    }

    /**
     * Notes how many objects of the running part are done.
     * @param {number} completed Objects that are done.
     * @param {number} total All objects of the part.
     * @returns {number} Number of objects at which to ask again.
     */
    count(completed, total) {
        this.#move(completed, total)
        const isLast = total > 0 && completed === total
        if (isLast ? this.#mayFollowAtOnce() : this.#isDue()) {
            this.#report({ completed, total })
        }

        return ProjectProgress.#next(completed, total)
    }

    /**
     * Moves on within the running part.
     * @param {number} completed Work that is done.
     * @param {number} total All work of the part.
     * @returns {void}
     */
    #move(completed, total) {
        if (!(total > 0)) return

        const share = Math.min(1, completed / total)
        this.#position = Math.max(
            this.#position,
            this.#start + share * (this.#end - this.#start)
        )
    }

    /**
     * Returns the place of a loop at which the clock is read again. The end of
     * the loop is always one of these places.
     * @param {number} completed Work that is done.
     * @param {number} total All work of the loop.
     * @returns {number}
     */
    static #next(completed, total) {
        const next = completed + Math.max(1, Math.ceil(total / STOPS))

        return completed < total ? Math.min(next, total) : next
    }

    /**
     * Tells whether the pause since the last row is over.
     * @returns {boolean}
     */
    #isDue() {
        return Date.now() - this.#lastRow >= PAUSE
    }

    /**
     * Tells whether a row may follow the last one at once, and counts it.
     * @returns {boolean}
     */
    #mayFollowAtOnce() {
        const pauses = Math.max(0, Date.now() - this.#lastRow) / PAUSE
        const reserve = Math.min(RESERVE, this.#reserve + pauses)
        if (reserve < 1) return false

        this.#reserve = reserve - 1

        return true
    }

    /**
     * Passes a row on. The file is fine when the listener fails, so its reader
     * must not get to see that error.
     * @param {{ completed: number, total: number }} [counts] Objects of the running step.
     * @returns {void}
     */
    #report(counts) {
        if (!this.#phase || this.#failure) return

        const row = ToolkitProgress.create({
            stage: 'project',
            completed: this.#completed,
            total: this.#names.length,
            detail: this.#name,
            document: { phase: this.#phase, ...counts },
            work: this.work
        })
        this.#lastRow = Date.now()
        try {
            // Whatever the caller does with a row is no part of the loading.
            WorkProgress.during(null, () => this.#onProgress(row))
        } catch (cause) {
            this.#failure = { cause }
        }
    }
}

Object.freeze(ProjectProgress.prototype)
Object.freeze(ProjectProgress)
