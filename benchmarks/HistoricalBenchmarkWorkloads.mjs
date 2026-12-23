import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { BenchmarkCaseCatalog } from './BenchmarkCaseCatalog.mjs'
import { SyntheticCircuitJsonFactory } from './SyntheticCircuitJsonFactory.mjs'

/**
 * Binds the frozen workloads to the 1.0.17 API that recorded the baseline.
 */
export class HistoricalBenchmarkWorkloads {
    /**
     * Loads the frozen workloads on an extracted 1.0.17 source tree.
     * @param {string} packageRoot Extracted 1.0.17 package root.
     * @param {string[]} [ids] Needed cases, all by default.
     * @returns {Promise<Map<string, () => number>>} Workloads by case id.
     */
    static async load(packageRoot, ids) {
        const api = await import(
            pathToFileURL(resolve(packageRoot, 'src/index.mjs')).href
        )
        const catalog = BenchmarkCaseCatalog.load()
        const cases = catalog.cases.filter(({ id }) => !ids || ids.includes(id))
        const fixture = HistoricalBenchmarkWorkloads.#fixture(
            api,
            catalog.fixture
        )
        if (
            cases.some(
                ({ workload }) => workload.operation === 'parse-and-index'
            )
        ) {
            fixture.largeText = JSON.stringify(
                SyntheticCircuitJsonFactory.largeDocument(
                    catalog.fixture.largeDocument.elementCount
                )
            )
        }
        const operations = {
            'parse-and-index': HistoricalBenchmarkWorkloads.#parseAndIndex,
            'grid-hit-test': HistoricalBenchmarkWorkloads.#gridHitTest,
            'net-name-filter': HistoricalBenchmarkWorkloads.#netNameFilter,
            'render-sides': HistoricalBenchmarkWorkloads.#renderSides,
            'indexed-id-lookup': HistoricalBenchmarkWorkloads.#indexedIdLookup
        }
        return new Map(
            cases.map(({ id, workload }) => {
                const operation = operations[workload.operation]
                if (!operation) {
                    throw new Error(
                        `Unknown benchmark workload operation: ${workload.operation}`
                    )
                }
                return [id, () => operation(api, workload, fixture)]
            })
        )
    }

    /**
     * Creates the small fixture documents with the indexes of 1.0.17.
     * @param {Record<string, any>} api Public 1.0.17 API.
     * @param {Record<string, any>} definition Fixture definition.
     * @returns {Record<string, any>} Fixture values.
     */
    static #fixture(api, definition) {
        const netlistDocument = SyntheticCircuitJsonFactory.netlistDocument(
            definition.netlistDocument
        )
        const netlistIndex = api.CircuitJsonIndexer.index(netlistDocument)
        return {
            interactiveDocument: SyntheticCircuitJsonFactory.interactiveBoard(
                definition.interactiveBoard
            ),
            netlistIndex,
            netlistPads: netlistIndex.elementsByType.get('pcb_smtpad') || []
        }
    }

    /**
     * Parses and indexes the frozen large document.
     * @param {Record<string, any>} api Public 1.0.17 API.
     * @param {Record<string, any>} _workload Workload descriptor.
     * @param {Record<string, any>} fixture Fixture values.
     * @returns {number} Parsed element count.
     */
    static #parseAndIndex(api, _workload, fixture) {
        const parsed = api.CircuitJsonParser.parseText(fixture.largeText)
        return api.CircuitJsonIndexer.index(parsed).elements.length
    }

    /**
     * Repeats hit testing over the catalog-defined coordinate grid.
     * @param {Record<string, any>} api Public 1.0.17 API.
     * @param {Record<string, any>} workload Workload descriptor.
     * @param {Record<string, any>} fixture Fixture values.
     * @returns {number} Total number of returned hit candidates.
     */
    static #gridHitTest(api, workload, fixture) {
        let candidateCount = 0
        for (let index = 0; index < workload.iterations; index += 1) {
            candidateCount += api.PcbInteractionPrimitiveModel.hitTest(
                fixture[workload.source],
                {
                    x:
                        (index % workload.xCycle) * workload.spacing +
                        workload.xOffset,
                    y:
                        (index % workload.yCycle) * workload.spacing +
                        workload.yOffset
                },
                { tolerance: workload.tolerance }
            ).length
        }
        return candidateCount
    }

    /**
     * Repeats the net-name filters over the indexed pad set.
     * @param {Record<string, any>} _api Public 1.0.17 API.
     * @param {Record<string, any>} workload Workload descriptor.
     * @param {Record<string, any>} fixture Fixture values.
     * @returns {number} Number of matched pads.
     */
    static #netNameFilter(_api, workload, fixture) {
        let matches = 0
        for (let index = 0; index < workload.netCount; index += 1) {
            const netName = `${workload.netNamePrefix}${index}`
            matches += fixture.netlistPads.filter(
                (pad) => pad.net === netName
            ).length
        }
        return matches
    }

    /**
     * Renders every catalog-defined board side.
     * @param {Record<string, any>} api Public 1.0.17 API.
     * @param {Record<string, any>} workload Workload descriptor.
     * @param {Record<string, any>} fixture Fixture values.
     * @returns {number} Combined SVG length.
     */
    static #renderSides(api, workload, fixture) {
        return workload.sides.reduce(
            (length, side) =>
                length +
                api.CircuitJsonPcbSvgRenderer.render(fixture[workload.source], {
                    side
                }).length,
            0
        )
    }

    /**
     * Reuses one prepared index for the catalog-defined id lookups.
     * @param {Record<string, any>} _api Public 1.0.17 API.
     * @param {Record<string, any>} workload Workload descriptor.
     * @param {Record<string, any>} fixture Fixture values.
     * @returns {number} Number of successful lookups.
     */
    static #indexedIdLookup(_api, workload, fixture) {
        let matches = 0
        const { elementsById } = fixture[workload.source]
        for (let index = 0; index < workload.iterations; index += 1) {
            matches += elementsById.has(
                `${workload.idPrefix}${index % workload.modulus}`
            )
                ? 1
                : 0
        }
        return matches
    }
}
