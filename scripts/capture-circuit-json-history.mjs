import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

import { CircuitJsonUpstreamContractMerger } from './CircuitJsonUpstreamContractMerger.mjs'
import { CircuitJsonUpstreamSchemaCompiler } from './CircuitJsonUpstreamSchemaCompiler.mjs'

const REFERENCE_PACKAGE = 'circuit-json'
const FIRST_VERSION = '0.0.446'
const PARALLEL_DOWNLOADS = 6
const repositoryRoot = fileURLToPath(new URL('../', import.meta.url))
const historyFile = fileURLToPath(
    new URL('circuit-json-history.json', import.meta.url)
)
const run = promisify(execFile)

/**
 * Captures one contract that covers every published circuit-json version from
 * the first one the toolkit was pinned to up to the one before the current pin.
 */
class CircuitJsonHistoryCapture {
    /**
     * Downloads, compiles, and merges all earlier versions.
     * @returns {Promise<void>}
     */
    static async run() {
        const pinned = JSON.parse(
            await readFile(path.join(repositoryRoot, 'package.json'), 'utf8')
        ).devDependencies[REFERENCE_PACKAGE]
        const versions = await CircuitJsonHistoryCapture.#versions(pinned)
        // Below node_modules the packages find the pinned zod on their own.
        const cache = path.join(repositoryRoot, 'node_modules', '.cache')
        await mkdir(cache, { recursive: true })
        const directory = await mkdtemp(path.join(cache, 'circuit-json-'))
        try {
            const queue = [...versions]
            const integrities = new Map()
            await Promise.all(
                Array.from({ length: PARALLEL_DOWNLOADS }, async () => {
                    while (queue.length > 0) {
                        const version = queue.shift()
                        integrities.set(
                            version,
                            await CircuitJsonHistoryCapture.#download(
                                directory,
                                version
                            )
                        )
                    }
                })
            )
            let contract = null
            for (const version of [...versions].reverse()) {
                const module = await import(
                    pathToFileURL(
                        path.join(directory, version, 'package/dist/index.mjs')
                    ).href
                )
                const compiled = CircuitJsonUpstreamSchemaCompiler.compile(
                    module.any_circuit_element
                )
                contract = contract
                    ? CircuitJsonUpstreamContractMerger.merge(
                          contract,
                          compiled
                      )
                    : compiled
            }
            await writeFile(
                historyFile,
                `${JSON.stringify({
                    schema: 'circuitjson-toolkit.schema-history.v1',
                    package: REFERENCE_PACKAGE,
                    versions: versions.map((version) => ({
                        version,
                        integrity: integrities.get(version)
                    })),
                    contract
                })}\n`
            )
            process.stdout.write(
                `Merged ${versions.length} earlier versions of ${REFERENCE_PACKAGE}.\n`
            )
        } finally {
            await rm(directory, { recursive: true, force: true })
        }
    }

    /**
     * Lists the published versions before the pinned one, oldest first.
     * @param {string} pinned Pinned exact version.
     * @returns {Promise<string[]>} Exact versions.
     */
    static async #versions(pinned) {
        const { stdout } = await run('npm', [
            'view',
            REFERENCE_PACKAGE,
            'versions',
            '--json'
        ])
        const order = CircuitJsonHistoryCapture.#order
        return JSON.parse(stdout)
            .filter(
                (version) =>
                    /^\d+\.\d+\.\d+$/u.test(version) &&
                    order(version, FIRST_VERSION) >= 0 &&
                    order(version, pinned) < 0
            )
            .sort(order)
    }

    /**
     * Compares two exact versions numerically.
     * @param {string} left First version.
     * @param {string} right Second version.
     * @returns {number} Sort order.
     */
    static #order(left, right) {
        const [a, b] = [left, right].map((version) =>
            version.split('.').map(Number)
        )
        return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
    }

    /**
     * Downloads and unpacks one version.
     * @param {string} directory Working directory.
     * @param {string} version Exact version.
     * @returns {Promise<string>} Integrity of the package archive.
     */
    static async #download(directory, version) {
        const target = path.join(directory, version)
        await mkdir(target)
        const { stdout } = await run('npm', [
            'pack',
            `${REFERENCE_PACKAGE}@${version}`,
            '--silent',
            '--pack-destination',
            target
        ])
        const archive = path.join(target, stdout.trim())
        await run('tar', ['xzf', archive, '-C', target])
        const digest = createHash('sha512')
            .update(await readFile(archive))
            .digest('base64')
        return `sha512-${digest}`
    }
}

await CircuitJsonHistoryCapture.run()
