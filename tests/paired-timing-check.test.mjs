import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { PairedBenchmark } from '../benchmarks/PairedBenchmark.mjs'
import { BaselinePackage } from '../scripts/BaselinePackage.mjs'
import { PairedTimingCheck } from '../scripts/PairedTimingCheck.mjs'

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url))

/**
 * Builds a comparison whose recorded render time was exceeded.
 * @param {Record<string, any>[]} [additionalGates] Further gates.
 * @returns {Record<string, any>} Failed comparison.
 */
function failedComparison(additionalGates = []) {
    const gates = [
        {
            id: 'render',
            kind: 'large-case-time-regression',
            requirement: 'at most 5% slower',
            baseline: 5,
            current: 8,
            limit: 5.25,
            passed: false
        },
        {
            id: 'lookup',
            kind: 'small-case-time-regression',
            requirement: 'at most 10% slower',
            baseline: 0.5,
            current: 0.5,
            limit: 0.55,
            passed: true
        },
        ...additionalGates
    ]
    return {
        schema: 'test',
        recordedTimesApply: true,
        passed: false,
        gates,
        failures: gates.filter((gate) => !gate.passed).map((gate) => gate.id)
    }
}

/**
 * Builds paired samples of twenty processes on a machine with other work.
 * @param {string} id Case id.
 * @param {number} ratio Candidate time in parts of the reference time.
 * @param {number} [count] Number of processes.
 * @returns {Record<string, any>[]} Samples of every process.
 */
function pairedProcesses(id, ratio, count = 20) {
    return Array.from({ length: count }, (_, index) => {
        const interruption = index % 3 === 0 ? 40 : 0
        return {
            id,
            referenceSamples: [8, 8, 8 + interruption],
            candidateSamples: [8 * ratio + interruption, 8 * ratio, 90]
        }
    })
}

test('a busy machine that slows both versions down does not fail the time limits', () => {
    const decided = PairedTimingCheck.decide(
        failedComparison(),
        pairedProcesses('render', 1)
    )

    assert.equal(decided.passed, true)
    assert.deepEqual(decided.failures, [])
    assert.deepEqual(decided.gates[0].paired, {
        processCount: 20,
        reference: 8,
        candidate: 8,
        ratio: 1,
        limit: 1.05
    })
    assert.equal(decided.gates[0].current, 8)
    assert.equal(decided.gates[1].paired, undefined)
})

test('a slower candidate fails with the unchanged percentage', () => {
    const rejected = PairedTimingCheck.decide(
        failedComparison(),
        pairedProcesses('render', 1.051)
    )
    assert.equal(rejected.passed, false)
    assert.equal(rejected.failures.length, 1)
    assert.match(rejected.failures[0], /render .*5% slower; measured 1\.051 /u)

    const accepted = PairedTimingCheck.decide(
        failedComparison(),
        pairedProcesses('render', 1.05)
    )
    assert.equal(accepted.passed, true)
})

test('primary cases still have to be a fifth faster than 1.0.17', () => {
    const comparison = {
        passed: false,
        gates: [
            {
                id: 'parse',
                kind: 'primary-time-improvement',
                requirement: 'at least 20% faster',
                baseline: 160,
                current: 140,
                limit: 128,
                passed: false
            }
        ],
        failures: ['parse']
    }
    const decide = (ratio) =>
        PairedTimingCheck.decide(comparison, pairedProcesses('parse', ratio))
            .passed

    assert.equal(decide(0.79), true)
    assert.equal(decide(0.81), false)
})

test('paired timings decide failed time limits only', () => {
    const cloneGate = {
        id: 'context-reuse',
        kind: 'duplicate-graph-clone-reduction',
        requirement: 'at least 25% smaller',
        baseline: 100,
        current: 90,
        limit: 75,
        passed: false
    }
    const comparison = failedComparison([cloneGate])

    assert.equal(PairedTimingCheck.canDecide(failedComparison()), true)
    assert.equal(PairedTimingCheck.canDecide(comparison), false)
    assert.equal(
        PairedTimingCheck.canDecide({ gates: [{ passed: true }] }),
        false
    )
    const decided = PairedTimingCheck.decide(
        comparison,
        pairedProcesses('render', 0.9)
    )
    assert.equal(decided.passed, false)
    assert.match(decided.failures[0], /context-reuse .*25% smaller/u)
})

test('incomplete paired evidence is rejected', () => {
    const decide = (runs) => PairedTimingCheck.decide(failedComparison(), runs)

    assert.throws(
        () => decide(pairedProcesses('render', 1.02, 19)),
        /require 20 processes: render/u
    )
    assert.throws(
        () => decide(pairedProcesses('render', 1.2, 19)),
        /require 20 processes: render/u
    )
    assert.throws(
        () => decide(pairedProcesses('render', 0.8, 7)),
        /require 8 processes: render/u
    )
    assert.throws(
        () => decide(pairedProcesses('other', 0.9)),
        /samples are invalid: render/u
    )
})

test('a case far below its limit is decided by the first processes', () => {
    const decided = PairedTimingCheck.decide(
        failedComparison(),
        pairedProcesses('render', 0.9, 8)
    )

    assert.equal(decided.passed, true)
    assert.equal(decided.gates[0].paired.processCount, 8)
})

test('paired runs take turns and keep the frozen warmups and samples', () => {
    for (const referenceFirst of [true, false]) {
        const calls = []
        const run = (name) => () => {
            calls.push(name)
            return 7
        }
        const [result] = PairedBenchmark.run(
            [
                {
                    id: 'case',
                    warmups: 1,
                    sampleCount: 3,
                    expectedResult: 7,
                    run: run('new')
                }
            ],
            new Map([['case', run('old')]]),
            { referenceFirst }
        )
        const [first, second] = referenceFirst ? ['old', 'new'] : ['new', 'old']

        assert.deepEqual(calls, [
            ...[first, second],
            ...[first, second],
            ...[second, first],
            ...[first, second]
        ])
        assert.equal(result.referenceSamples.length, 3)
        assert.equal(result.candidateSamples.length, 3)
    }
})

test('paired runs warm all cases up and measure the requested ones only', () => {
    const calls = []
    const entry = (id) => ({
        id,
        warmups: 1,
        sampleCount: 1,
        expectedResult: 1,
        run: () => calls.push(`new ${id}`) && 1
    })
    const result = PairedBenchmark.run(
        [entry('a'), entry('b')],
        new Map(
            ['a', 'b'].map((id) => [id, () => calls.push(`old ${id}`) && 1])
        ),
        { ids: ['b'], referenceFirst: true }
    )

    assert.deepEqual(calls, [
        'old a',
        'new a',
        'old b',
        'new b',
        'old b',
        'new b'
    ])
    assert.deepEqual(
        result.map(({ id }) => id),
        ['b']
    )
})

test('cases with own warmups run nothing of the other cases', () => {
    const calls = []
    const entry = (id) => ({
        id,
        warmups: 1,
        sampleCount: 1,
        expectedResult: 1,
        run: () => calls.push(`new ${id}`) && 1
    })
    PairedBenchmark.run(
        [entry('a'), entry('b')],
        new Map(
            ['a', 'b'].map((id) => [id, () => calls.push(`old ${id}`) && 1])
        ),
        { ids: ['b'], ownWarmups: true, referenceFirst: true }
    )

    assert.deepEqual(calls, ['old b', 'new b', 'old b', 'new b'])
})

test('paired runs reject a workload with another result', () => {
    const entry = {
        id: 'case',
        warmups: 1,
        sampleCount: 1,
        expectedResult: 7,
        run: () => 7
    }
    assert.throws(
        () => PairedBenchmark.run([entry], new Map([['case', () => 8]])),
        /result differs for case/u
    )
    assert.throws(
        () => PairedBenchmark.run([entry], new Map()),
        /Missing benchmark reference: case/u
    )
})

test('the reference is the approved 1.0.17 source and leaves nothing behind', async () => {
    const baseline = await BaselinePackage.create(repositoryRoot)
    const metadata = JSON.parse(
        await readFile(join(baseline.packageRoot, 'package.json'), 'utf8')
    )
    await access(join(baseline.packageRoot, 'src/index.mjs'))
    await baseline.cleanup()

    assert.equal(metadata.version, '1.0.17')
    await assert.rejects(access(baseline.packageRoot), { code: 'ENOENT' })
})
