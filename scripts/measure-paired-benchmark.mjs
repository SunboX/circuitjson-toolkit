import { CircuitJsonBenchmarkSuite } from '../benchmarks/CircuitJsonBenchmarkSuite.mjs'
import { HistoricalBenchmarkWorkloads } from '../benchmarks/HistoricalBenchmarkWorkloads.mjs'
import { PairedBenchmark } from '../benchmarks/PairedBenchmark.mjs'

const [referenceRoot, order, warmups, ...ids] = process.argv.slice(2)
const ownWarmups = warmups === 'own-warmups'
const needed = ownWarmups ? ids : undefined
const cases = CircuitJsonBenchmarkSuite.cases(needed)
const references = await HistoricalBenchmarkWorkloads.load(
    referenceRoot,
    needed
)

process.stdout.write(
    JSON.stringify(
        PairedBenchmark.run(cases, references, {
            ids,
            ownWarmups,
            referenceFirst: order === 'reference-first'
        })
    )
)
