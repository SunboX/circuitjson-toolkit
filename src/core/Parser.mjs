import { DocumentResult } from './contracts/DocumentResult.mjs'
import { ToolkitDiagnostic } from './contracts/ToolkitDiagnostic.mjs'
import { ToolkitError } from './contracts/ToolkitError.mjs'
import { ToolkitProgress } from './contracts/ToolkitProgress.mjs'
import { AsyncInputOwnership } from './AsyncInputOwnership.mjs'
import { BinaryDataSnapshot } from './context/BinaryDataSnapshot.mjs'
import { ParserOptions } from './ParserOptions.mjs'
import { WorkProgress } from './WorkProgress.mjs'
import { CircuitJsonLegacyNormalizer } from './context/CircuitJsonLegacyNormalizer.mjs'
import { ParserWorkerClient } from './worker/ParserWorkerClient.mjs'

const PROGRESS_MESSAGES = {
    detect: 'Detecting CircuitJSON input.',
    decode: 'Decoding CircuitJSON.',
    validate: 'Validating CircuitJSON.',
    complete: 'CircuitJSON parsing complete.'
}

/** Share of the time that a file takes to become rows. */
const DECODE_SHARE = 0.35

/**
 * Parses standalone CircuitJSON inputs into canonical document envelopes.
 */
export class Parser {
    /**
     * Parses one CircuitJSON input synchronously.
     * @param {{ fileName: string, data: string | ArrayBuffer | Uint8Array, assets?: object[] }} input Parser input.
     * @param {Record<string, any>} [options] Common parser options.
     * @returns {Record<string, any>} Canonical document result.
     */
    static parse(input, options = {}) {
        try {
            const normalized = ParserOptions.normalize(input, options)
            if (normalized.options.worker === true) {
                throw Parser.#workerSyncError(normalized.input.fileName)
            }
            return Parser.#parseNormalized(normalized)
        } catch (error) {
            throw Parser.#parseError(error, input)
        }
    }

    /**
     * Parses one CircuitJSON input without throwing public parse failures.
     * @param {{ fileName: string, data: string | ArrayBuffer | Uint8Array, assets?: object[] }} input Parser input.
     * @param {Record<string, any>} [options] Common parser options.
     * @returns {{ ok: true, value: Record<string, any> } | { ok: false, error: ToolkitError, diagnostics: object[] }} Discriminated parse result.
     */
    static tryParse(input, options = {}) {
        try {
            return { ok: true, value: Parser.parse(input, options) }
        } catch (error) {
            const normalized = Parser.#parseError(error, input)
            return {
                ok: false,
                error: normalized,
                diagnostics: [
                    ToolkitDiagnostic.create({
                        code: normalized.code,
                        severity: 'error',
                        message: normalized.message,
                        source: normalized.source
                    })
                ]
            }
        }
    }

    /**
     * Parses one CircuitJSON input through the currently available direct path.
     * @param {{ fileName: string, data: string | ArrayBuffer | Uint8Array, assets?: object[] }} input Parser input.
     * @param {Record<string, any>} [options] Common parser options.
     * @returns {Promise<Record<string, any>>} Canonical document result.
     */
    static async parseAsync(input, options = {}) {
        let normalized
        const inputOwned = AsyncInputOwnership.ownsParser(input)
        try {
            normalized = ParserOptions.normalize(input, options)
            if (Parser.#isAborted(normalized.options.signal)) {
                throw Parser.#cancelledError(normalized.input.fileName)
            }
            Parser.#assertReports(
                normalized.options.reports,
                normalized.input.fileName
            )
        } catch (error) {
            throw Parser.#parseError(error, input)
        }

        const useWorker =
            normalized.options.worker === true ||
            (normalized.options.worker === 'auto' &&
                normalized.options.retainSource !== 'reference' &&
                ParserWorkerClient.isDefaultAvailable())
        if (useWorker) {
            const attempt = await ParserWorkerClient.parseDefault(
                normalized.input,
                normalized.options
            )
            if (attempt.ok) return attempt.value
            if (normalized.options.worker !== 'auto' || !attempt.unavailable) {
                throw attempt.error
            }
            ParserWorkerClient.disposeDefault()
        }

        try {
            if (!inputOwned) {
                normalized = Parser.#ownAsyncInput(normalized)
            }
        } catch (error) {
            throw Parser.#parseError(error, input)
        }

        let progress = Parser.#progress(normalized, 'detect')
        Parser.#assertNotCancelled(normalized)
        progress = Parser.#progress(normalized, 'decode', progress)
        Parser.#assertNotCancelled(normalized)
        let model
        try {
            model = Parser.#decode(normalized)
        } catch (error) {
            throw Parser.#parseError(error, input)
        }

        Parser.#assertNotCancelled(normalized)
        progress = Parser.#progress(normalized, 'validate', progress)
        Parser.#assertNotCancelled(normalized)
        let document
        try {
            document = Parser.#document(normalized, model)
        } catch (error) {
            throw Parser.#parseError(error, input)
        }
        Parser.#assertNotCancelled(normalized)
        Parser.#progress(normalized, 'complete', progress)
        Parser.#assertNotCancelled(normalized)
        return document
    }

    /**
     * Performs bounded detection for canonical CircuitJSON array inputs.
     * @param {unknown} input Parser input candidate.
     * @returns {boolean} Whether the input is supported.
     */
    static supports(input) {
        return ParserOptions.supports(input)
    }

    /**
     * Decodes and validates one normalized request exactly once.
     * @param {{ input: { fileName: string, data: string | ArrayBuffer | Uint8Array, assets: object[] }, options: Record<string, any> }} normalized Normalized request.
     * @returns {Record<string, any>} Canonical document result.
     */
    static #parseNormalized(normalized) {
        Parser.#assertReports(
            normalized.options.reports,
            normalized.input.fileName
        )
        const model = WorkProgress.part(
            DECODE_SHARE,
            () => Parser.#decode(normalized),
            'decode'
        )
        return WorkProgress.part(
            1,
            () => Parser.#document(normalized, model),
            'validate'
        )
    }

    /**
     * Captures parser bytes and selected assets before the first host callback.
     * @param {{ input: { fileName: string, data: string | ArrayBuffer | Uint8Array, assets: object[] }, options: { decodeAssets: string } }} normalized Normalized request.
     * @returns {Record<string, any>} Request with one owned input boundary.
     */
    static #ownAsyncInput(normalized) {
        const data = normalized.input.data
        return {
            ...normalized,
            input: {
                ...normalized.input,
                data:
                    typeof data === 'string'
                        ? data
                        : BinaryDataSnapshot.clone(data),
                assets: ParserOptions.assets(
                    normalized.input.assets,
                    normalized.options.decodeAssets
                )
            }
        }
    }

    /**
     * Decodes one normalized payload and enforces the model-array boundary.
     * @param {{ input: { data: string | ArrayBuffer | Uint8Array } }} normalized Normalized request.
     * @returns {object[]} Decoded CircuitJSON model.
     */
    static #decode(normalized) {
        let model = JSON.parse(ParserOptions.text(normalized.input.data))
        if (!Array.isArray(model)) {
            throw new TypeError('Expected a CircuitJSON element array.')
        }
        if (normalized.options.extensions === 'full') {
            model = CircuitJsonLegacyNormalizer.normalize(model, {
                owned: true
            })
        }
        return model
    }

    /**
     * Validates one model and creates its canonical document envelope.
     * @param {{ input: { fileName: string, assets: object[] }, sourceReference: object, options: { decodeAssets: string, retainSource: string } }} normalized Normalized request.
     * @param {object[]} model Decoded CircuitJSON model.
     * @returns {Record<string, any>} Canonical document result.
     */
    static #document(normalized, model) {
        const runtime =
            normalized.options.retainSource === 'reference'
                ? { sourceReference: normalized.sourceReference }
                : {}
        return DocumentResult.createValidatedOwned(
            {
                fileName: normalized.input.fileName,
                fileType: 'circuitjson',
                format: 'circuitjson',
                model,
                extensions: {},
                assets: ParserOptions.assets(
                    normalized.input.assets,
                    normalized.options.decodeAssets
                )
            },
            runtime
        )
    }

    /**
     * Emits one ordered direct-parser progress row when requested.
     * @param {{ options: { onProgress?: Function } }} normalized Normalized request.
     * @param {'detect' | 'decode' | 'validate' | 'complete'} stage Common progress stage.
     * @param {Record<string, any> | null} [previous] Previous progress row.
     * @returns {Record<string, any> | null} Emitted row or the prior state.
     */
    static #progress(normalized, stage, previous = null) {
        if (!normalized.options.onProgress) return previous
        const row = ToolkitProgress.create(
            { stage, message: PROGRESS_MESSAGES[stage] },
            previous
        )
        normalized.options.onProgress(row)
        return row
    }

    /**
     * Rejects report ids because CircuitJSON exposes no eager parser reports.
     * @param {string[]} reports Requested report ids.
     * @param {string} source Source file name.
     * @returns {void}
     */
    static #assertReports(reports, source) {
        if (!reports.length) return
        throw new ToolkitError(
            `CircuitJSON parser report is unavailable: ${reports[0]}.`,
            {
                code: 'ERR_CAPABILITY_UNAVAILABLE',
                category: 'unsupported',
                format: 'circuitjson',
                source,
                details: { reports }
            }
        )
    }

    /**
     * Normalizes public parse failures while preserving typed option failures.
     * @param {unknown} error Failure candidate.
     * @param {unknown} input Original parser input.
     * @returns {ToolkitError} Typed parser failure.
     */
    static #parseError(error, input) {
        return ToolkitError.from(error, {
            code: 'ERR_CIRCUITJSON_PARSE',
            category: 'parse',
            format: 'circuitjson',
            source: ParserOptions.fileName(input)
        })
    }

    /**
     * Creates the synchronous worker-mode error.
     * @param {string} source Source file name.
     * @returns {ToolkitError} Typed unsupported error.
     */
    static #workerSyncError(source) {
        return new ToolkitError(
            'Synchronous CircuitJSON parsing cannot use a worker.',
            {
                code: 'ERR_WORKER_SYNC_UNAVAILABLE',
                category: 'unsupported',
                format: 'circuitjson',
                source
            }
        )
    }

    /**
     * Creates a pre-start cancellation error.
     * @param {string} source Source file name.
     * @returns {ToolkitError} Typed cancellation error.
     */
    static #cancelledError(source) {
        return new ToolkitError('CircuitJSON parsing was cancelled.', {
            code: 'ERR_CANCELLED',
            category: 'cancelled',
            format: 'circuitjson',
            source
        })
    }

    /**
     * Rejects an aborted direct request between parser phases.
     * @param {{ input: { fileName: string }, options: { signal?: unknown } }} normalized Normalized request.
     * @returns {void}
     */
    static #assertNotCancelled(normalized) {
        if (!Parser.#isAborted(normalized.options.signal)) return
        throw Parser.#cancelledError(normalized.input.fileName)
    }

    /**
     * Reads a genuine optional AbortSignal through its platform getter.
     * @param {unknown} signal Signal candidate.
     * @returns {boolean} Whether the signal is aborted.
     */
    static #isAborted(signal) {
        if (signal === undefined || signal === null) return false
        const descriptor = Object.getOwnPropertyDescriptor(
            AbortSignal.prototype,
            'aborted'
        )
        if (typeof descriptor?.get !== 'function') {
            throw new TypeError('AbortSignal state is unavailable.')
        }
        try {
            return Boolean(descriptor.get.call(signal))
        } catch {
            throw new TypeError('CircuitJSON signal must be an AbortSignal.')
        }
    }
}
