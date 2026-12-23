import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { BaselinePackage } from './BaselinePackage.mjs'

const execFileAsync = promisify(execFile)
const PROCESS_COUNT = 20

/**
 * Decides exceeded time limits by timing the candidate and 1.0.17 in turns.
 *
 * The recorded baseline times hold for an idle machine only. A busy machine
 * exceeds them without any change of the code, but it slows both versions.
 */
export class PairedTimingCheck {
    /**
     * Times both versions of the failed cases in independent processes.
     * @param {Record<string, any>} comparison Failed benchmark comparison.
     * @param {{ packageRoot: string, provenance: Record<string, any> }} candidate Extracted package candidate.
     * @param {string} repositoryRoot Repository root.
     * @returns {Promise<Record<string, any>[][]>} Case samples of every process.
     */
    static async measure(comparison, candidate, repositoryRoot) {
        const ids = PairedTimingCheck.#failedTimings(comparison).map(
            (gate) => gate.id
        )
        const baseline = await BaselinePackage.create(repositoryRoot)
        const script = fileURLToPath(
            new URL('./measure-paired-benchmark.mjs', import.meta.url)
        )
        try {
            const processes = []
            for (let index = 0; index < PROCESS_COUNT; index += 1) {
                const { stdout } = await execFileAsync(
                    process.execPath,
                    [
                        '--expose-gc',
                        script,
                        baseline.packageRoot,
                        index % 2 === 0 ? 'reference-first' : 'candidate-first',
                        ...ids
                    ],
                    {
                        cwd: repositoryRoot,
                        env: {
                            ...process.env,
                            CIRCUITJSON_BENCHMARK_PACKAGE_ROOT:
                                candidate.packageRoot
                        },
                        maxBuffer: 20 * 1024 * 1024
                    }
                )
                processes.push(JSON.parse(stdout))
            }
            return processes
        } finally {
            await baseline.cleanup()
        }
    }

    /**
     * Tells whether a comparison failed at time limits only.
     * @param {Record<string, any>} comparison Benchmark comparison.
     * @returns {boolean} True when paired timings can decide it.
     */
    static canDecide(comparison) {
        const failed = comparison.gates.filter((gate) => !gate.passed)
        return (
            failed.length > 0 &&
            failed.length ===
                PairedTimingCheck.#failedTimings(comparison).length
        )
    }

    /**
     * Applies the unchanged percentages of failed time limits to paired runs.
     * @param {Record<string, any>} comparison Comparison with recorded times.
     * @param {Record<string, any>[][]} processes Case samples of every process.
     * @returns {Record<string, any>} Decided comparison.
     */
    static decide(comparison, processes) {
        if (processes.length < PROCESS_COUNT) {
            throw new Error(
                `Paired benchmarks require ${PROCESS_COUNT} processes.`
            )
        }
        const disputed = PairedTimingCheck.#failedTimings(comparison)
        const gates = comparison.gates.map((gate) => {
            if (!disputed.includes(gate)) return gate
            const times = PairedTimingCheck.#times(processes, gate.id)
            const ratio = Number((times.candidate / times.reference).toFixed(6))
            const limit = Number((gate.limit / gate.baseline).toFixed(4))
            return {
                ...gate,
                passed: ratio <= limit,
                paired: {
                    processCount: processes.length,
                    ...times,
                    ratio,
                    limit
                }
            }
        })
        const failures = gates
            .filter((gate) => !gate.passed)
            .map((gate) =>
                gate.paired
                    ? `${gate.id} ${gate.kind} requires ${gate.requirement}; ` +
                      `measured ${gate.paired.ratio} times the 1.0.17 time ` +
                      `in paired runs with limit ${gate.paired.limit}.`
                    : `${gate.id} ${gate.kind} requires ${gate.requirement}; ` +
                      `measured ${gate.current} with limit ${gate.limit}.`
            )
        return {
            ...comparison,
            passed: failures.length === 0,
            gates,
            failures
        }
    }

    /**
     * Selects the exceeded time limits of a comparison.
     * @param {Record<string, any>} comparison Benchmark comparison.
     * @returns {Record<string, any>[]} Failed timing gates.
     */
    static #failedTimings(comparison) {
        return comparison.gates.filter(
            (gate) =>
                !gate.passed &&
                /-time-(?:improvement|regression)$/u.test(gate.kind)
        )
    }

    /**
     * Returns the typical undisturbed time of both versions of one case.
     * @param {Record<string, any>[][]} processes Case samples of every process.
     * @param {string} id Case id.
     * @returns {{ reference: number, candidate: number }} Times in milliseconds.
     */
    static #times(processes, id) {
        const entries = processes.map((cases) =>
            cases.find((entry) => entry.id === id)
        )
        const times = Object.fromEntries(
            ['reference', 'candidate'].map((side) => {
                const samples = entries.map(
                    (entry) => entry?.[`${side}Samples`]
                )
                if (!samples.every((values) => values?.length > 0)) {
                    throw new Error(
                        `Paired benchmark samples are missing: ${id}.`
                    )
                }
                return [side, PairedTimingCheck.#lowerQuartile(samples.flat())]
            })
        )
        if (!(times.reference > 0) || !(times.candidate > 0)) {
            throw new Error(`Paired benchmark samples are invalid: ${id}.`)
        }
        return times
    }

    /**
     * Returns the lower quartile. Interruptions only ever add time, so it
     * varies less than the median and counts equally for both versions.
     * @param {number[]} values Times.
     * @returns {number} Lower quartile.
     */
    static #lowerQuartile(values) {
        const sorted = [...values].sort((left, right) => left - right)
        return sorted[Math.floor((sorted.length - 1) / 4)]
    }
}
