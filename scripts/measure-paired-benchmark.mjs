import { CircuitJsonBenchmarkSuite } from '../benchmarks/CircuitJsonBenchmarkSuite.mjs'
import { HistoricalBenchmarkWorkloads } from '../benchmarks/HistoricalBenchmarkWorkloads.mjs'
import { PairedBenchmark } from '../benchmarks/PairedBenchmark.mjs'

const [referenceRoot, order, ...ids] = process.argv.slice(2)
const cases = CircuitJsonBenchmarkSuite.cases()
const references = await HistoricalBenchmarkWorkloads.load(referenceRoot)

process.stdout.write(
    JSON.stringify(
        PairedBenchmark.run(cases, references, {
            ids,
            referenceFirst: order === 'reference-first'
        })
    )
)
