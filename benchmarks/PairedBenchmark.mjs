import { performance } from 'node:perf_hooks'

/**
 * Times two versions of the same workload in turns inside of one process, so
 * whatever slows the machine down slows both of them down.
 */
export class PairedBenchmark {
    /**
     * Measures the requested cases with their frozen sample count. The warmups
     * of all cases run before, the way the recorded times were taken. With
     * `ownWarmups` only the requested cases run at all, so none of them warms
     * up code for one version of another case.
     * @param {Record<string, any>[]} cases Executable candidate cases.
     * @param {Map<string, () => number>} references Reference workloads by id.
     * @param {{ ids?: string[], ownWarmups?: boolean, referenceFirst?: boolean }} [options] Measured cases, their warmups, and the leading side.
     * @returns {{ id: string, referenceSamples: number[], candidateSamples: number[] }[]} Samples of both sides.
     */
    static run(cases, references, options = {}) {
        const ids = options.ids || cases.map((entry) => entry.id)
        const pairs = cases
            .filter((entry) => !options.ownWarmups || ids.includes(entry.id))
            .map((entry) =>
                PairedBenchmark.#pair(entry, references, options.referenceFirst)
            )
        for (const { entry, sides } of pairs) {
            for (let index = 0; index < entry.warmups; index += 1) {
                for (const side of sides) PairedBenchmark.#time(entry, side)
            }
        }
        return pairs
            .filter(({ entry }) => ids.includes(entry.id))
            .map(({ entry, sides, reference, candidate }) => {
                for (let index = 0; index < entry.sampleCount; index += 1) {
                    // The leading side changes with every sample.
                    const turn = index % 2 === 0 ? sides : [...sides].reverse()
                    for (const side of turn) {
                        side.samples.push(PairedBenchmark.#time(entry, side))
                    }
                }
                return {
                    id: entry.id,
                    referenceSamples: reference.samples,
                    candidateSamples: candidate.samples
                }
            })
    }

    /**
     * Binds both versions of one case in the order of their first run.
     * @param {Record<string, any>} entry Benchmark case.
     * @param {Map<string, () => number>} references Reference workloads by id.
     * @param {boolean} [referenceFirst] Whether the reference leads.
     * @returns {Record<string, any>} Case with its two sides.
     */
    static #pair(entry, references, referenceFirst = false) {
        const run = references.get(entry.id)
        if (!run) throw new Error(`Missing benchmark reference: ${entry.id}.`)
        const reference = { run, samples: [] }
        const candidate = { run: entry.run, samples: [] }
        return {
            entry,
            reference,
            candidate,
            sides: referenceFirst
                ? [reference, candidate]
                : [candidate, reference]
        }
    }

    /**
     * Times one run and rejects output that differs from the catalog.
     * @param {Record<string, any>} entry Benchmark case.
     * @param {{ run: () => number }} side Measured side.
     * @returns {number} Elapsed milliseconds.
     */
    static #time(entry, side) {
        // Otherwise a run pays for the garbage of the version before it.
        globalThis.gc?.()
        const start = performance.now()
        const result = side.run()
        const elapsed = Number((performance.now() - start).toFixed(6))
        if (result !== entry.expectedResult) {
            throw new Error(
                `Benchmark workload result differs for ${entry.id}.`
            )
        }
        return elapsed
    }
}
