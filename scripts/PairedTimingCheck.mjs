import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { BaselinePackage } from './BaselinePackage.mjs'

const execFileAsync = promisify(execFile)
const PROCESS_COUNT = 20
const MEASURE_SCRIPT = fileURLToPath(
    new URL('./measure-paired-benchmark.mjs', import.meta.url)
)
const FIRST_PROCESS_COUNT = 8
const CLEAR_SHARE = 0.95

/**
 * Decides open time limits by timing the candidate and 1.0.17 in turns.
 *
 * The recorded baseline times hold for one idle machine with one Node version
 * only. A busy machine exceeds them without any change of the code, but it
 * slows both versions. Another environment has no recorded times at all.
 */
export class PairedTimingCheck {
    /**
     * Times both versions of the open cases in independent processes. Cases
     * far below their limit are finished after the first processes.
     * @param {Record<string, any>} comparison Failed benchmark comparison.
     * @param {{ packageRoot: string, provenance: Record<string, any> }} candidate Extracted package candidate.
     * @param {string} repositoryRoot Repository root.
     * @returns {Promise<Record<string, any>[]>} Samples of every case and process.
     */
    static async measure(comparison, candidate, repositoryRoot) {
        const baseline = await BaselinePackage.create(repositoryRoot)
        const environment = {
            ...process.env,
            CIRCUITJSON_BENCHMARK_PACKAGE_ROOT: candidate.packageRoot
        }
        const runs = []
        try {
            let gates = PairedTimingCheck.#openTimings(comparison)
            for (let index = 0; index < PROCESS_COUNT; index += 1) {
                if (index === FIRST_PROCESS_COUNT) {
                    gates = gates.filter(
                        (gate) => !PairedTimingCheck.#verdict(gate, runs).clear
                    )
                }
                const order =
                    index % 2 === 0 ? 'reference-first' : 'candidate-first'
                for (const ids of PairedTimingCheck.#groups(
                    comparison,
                    gates
                )) {
                    const { stdout } = await execFileAsync(
                        process.execPath,
                        [
                            '--expose-gc',
                            MEASURE_SCRIPT,
                            baseline.packageRoot,
                            order,
                            comparison.recordedTimesApply
                                ? 'all-warmups'
                                : 'own-warmups',
                            ...ids
                        ],
                        {
                            cwd: repositoryRoot,
                            env: environment,
                            maxBuffer: 20 * 1024 * 1024
                        }
                    )
                    runs.push(...JSON.parse(stdout))
                }
            }
            return runs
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
            failed.length === PairedTimingCheck.#openTimings(comparison).length
        )
    }

    /**
     * Applies the unchanged percentages of open time limits to paired runs.
     * @param {Record<string, any>} comparison Comparison with recorded times.
     * @param {Record<string, any>[]} runs Samples of every case and process.
     * @returns {Record<string, any>} Decided comparison.
     */
    static decide(comparison, runs) {
        const open = PairedTimingCheck.#openTimings(comparison)
        const gates = comparison.gates.map((gate) => {
            if (!open.includes(gate)) return gate
            const { clear, passed, ...paired } = PairedTimingCheck.#verdict(
                gate,
                runs
            )
            const required = clear ? FIRST_PROCESS_COUNT : PROCESS_COUNT
            if (paired.processCount < required) {
                throw new Error(
                    `Paired benchmarks require ${required} processes: ${gate.id}.`
                )
            }
            return { ...gate, passed, paired }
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
     * Selects the time limits that the recorded times did not confirm.
     * @param {Record<string, any>} comparison Benchmark comparison.
     * @returns {Record<string, any>[]} Open timing gates.
     */
    static #openTimings(comparison) {
        return comparison.gates.filter(
            (gate) =>
                !gate.passed &&
                /-time-(?:improvement|regression)$/u.test(gate.kind)
        )
    }

    /**
     * Groups open cases by process. Without recorded times every case runs in
     * its own process.
     * @param {Record<string, any>} comparison Benchmark comparison.
     * @param {Record<string, any>[]} gates Open timing gates.
     * @returns {string[][]} Case ids of every process.
     */
    static #groups(comparison, gates) {
        const ids = gates.map((gate) => gate.id)
        if (!comparison.recordedTimesApply) return ids.map((id) => [id])
        return ids.length > 0 ? [ids] : []
    }

    /**
     * Compares the typical undisturbed times of both versions of one case.
     * @param {Record<string, any>} gate Timing gate.
     * @param {Record<string, any>[]} runs Samples of every case and process.
     * @returns {{ processCount: number, reference: number, candidate: number, ratio: number, limit: number, passed: boolean, clear: boolean }} Measured verdict.
     */
    static #verdict(gate, runs) {
        const entries = runs.filter((entry) => entry.id === gate.id)
        const [reference, candidate] = ['reference', 'candidate'].map(
            (side) => {
                const samples = entries.map((entry) => entry[`${side}Samples`])
                return samples.every((values) => values?.length > 0)
                    ? PairedTimingCheck.#lowerQuartile(samples.flat())
                    : Number.NaN
            }
        )
        if (!(reference > 0) || !(candidate > 0)) {
            throw new Error(`Paired benchmark samples are invalid: ${gate.id}.`)
        }
        const ratio = Number((candidate / reference).toFixed(6))
        const limit = Number((gate.limit / gate.baseline).toFixed(4))
        return {
            processCount: entries.length,
            reference,
            candidate,
            ratio,
            limit,
            passed: ratio <= limit,
            clear: ratio <= limit * CLEAR_SHARE
        }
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
