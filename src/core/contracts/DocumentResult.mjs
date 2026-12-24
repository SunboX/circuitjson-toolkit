import { CircuitJsonValidationProof } from '../context/CircuitJsonValidationProof.mjs'
import { CircuitJsonExtensionBoundary } from '../context/CircuitJsonExtensionBoundary.mjs'
import { CircuitJsonReadOnlyDocument } from '../context/CircuitJsonReadOnlyDocument.mjs'
import { CircuitJsonSerializedInputAudit } from '../CircuitJsonSerializedInputAudit.mjs'
import { CIRCUIT_JSON_UPSTREAM_PROVENANCE } from '../CircuitJsonUpstreamSchema.mjs'
import { WorkProgress } from '../WorkProgress.mjs'
import { ToolkitAsset } from './ToolkitAsset.mjs'
import { ToolkitDiagnostic, cloneSafeValue } from './ToolkitDiagnostic.mjs'

const DOCUMENT_SCHEMA = 'ecad-toolkit.document.v1'
const EXTENSION_SCHEMA = 'ecad-toolkit.extension.v1'

/** Share of the time that a document takes to copy the facts of its source. */
const COPY_SHARE = 0.6

/**
 * Builds canonical document result envelopes.
 */
export class DocumentResult {
    /**
     * Creates one canonical document envelope without validating its model.
     * @param {Record<string, any>} [fields] Document fields.
     * @returns {Record<string, any>} Canonical document result.
     */
    static create(fields = {}) {
        return DocumentResult.#create(fields, false, false)
    }

    /**
     * Creates the common envelope with the requested extension ownership mode.
     * @param {Record<string, any>} fields Document fields.
     * @param {boolean} readonlyExtensions Whether to capture immutable extensions now.
     * @param {boolean} standardBuiltins Whether extension data is a toolkit-owned ordinary graph.
     * @param {boolean} [isTransferred] Whether another context seals the extension data.
     * @returns {Record<string, any>} Canonical document result.
     */
    static #create(
        fields,
        readonlyExtensions,
        standardBuiltins,
        isTransferred = false
    ) {
        const source = DocumentResult.#source(fields)
        const audit = CircuitJsonSerializedInputAudit.inspect(
            fields.model,
            source.fileName
        )
        return {
            schema: DOCUMENT_SCHEMA,
            id: String(
                fields.id || DocumentResult.sourceId('document', source)
            ),
            modelSchema: {
                name: CIRCUIT_JSON_UPSTREAM_PROVENANCE.package,
                version: CIRCUIT_JSON_UPSTREAM_PROVENANCE.version
            },
            model: Array.isArray(fields.model) ? fields.model : [],
            source,
            extensions: DocumentResult.extensionForSource(
                source.format,
                fields.extensions,
                {
                    isTransferred,
                    readonly: readonlyExtensions,
                    standardBuiltins
                }
            ),
            assets: Array.isArray(fields.assets)
                ? fields.assets.map((asset) =>
                      CircuitJsonReadOnlyDocument.protectOwnedAsset(
                          ToolkitAsset.create(asset)
                      )
                  )
                : [],
            diagnostics: [
                ...(Array.isArray(fields.diagnostics)
                    ? fields.diagnostics
                    : []),
                ...audit.diagnostics
            ].map((diagnostic) => ToolkitDiagnostic.create(diagnostic)),
            statistics: {
                ...cloneSafeValue(fields.statistics, {}),
                ...audit.statistics
            }
        }
    }

    /**
     * Creates a canonical envelope whose model is validated and immutable.
     * @param {Record<string, any>} [fields] Document fields.
     * @param {{ sourceReference?: object }} [runtime] Runtime-only fields.
     * @returns {Record<string, any>} Proven canonical document result.
     */
    static createValidated(fields = {}, runtime = {}) {
        return DocumentResult.#createValidated(fields, runtime, false)
    }

    /**
     * Creates a validated envelope by consuming toolkit-owned ordinary
     * extension data without an intermediate defensive graph copy. A
     * transferred document is sent to another context at once, which seals
     * its extension data on arrival, so it stays open here.
     * @param {Record<string, any>} [fields] Toolkit-owned document fields.
     * @param {{ sourceReference?: object, isTransferred?: boolean }} [runtime] Runtime-only fields.
     * @returns {Record<string, any>} Proven canonical document result.
     */
    static createValidatedOwned(fields = {}, runtime = {}) {
        return DocumentResult.#createValidated(fields, runtime, true)
    }

    /**
     * Creates one validated envelope with explicit extension provenance.
     * @param {Record<string, any>} fields Document fields.
     * @param {{ sourceReference?: object, isTransferred?: boolean }} runtime Runtime-only fields.
     * @param {boolean} standardBuiltins Whether extension data is toolkit-owned.
     * @returns {Record<string, any>} Proven canonical document result.
     */
    static #createValidated(fields, runtime, standardBuiltins) {
        const document = DocumentResult.#create(
            fields,
            true,
            standardBuiltins,
            standardBuiltins && runtime?.isTransferred === true
        )
        if (Object.hasOwn(runtime || {}, 'sourceReference')) {
            Object.defineProperty(document, 'sourceReference', {
                configurable: false,
                enumerable: false,
                value: runtime.sourceReference,
                writable: false
            })
        }
        return WorkProgress.part(1, () =>
            CircuitJsonValidationProof.validateAndAttach(document, {
                standardBuiltins
            })
        )
    }

    /**
     * Creates a stable id from normalized source identity only.
     * @param {string} prefix Id prefix.
     * @param {Record<string, any>} source Normalized source.
     * @returns {string} Stable source id.
     */
    static sourceId(prefix, source) {
        const identity = JSON.stringify({
            format: source.format,
            fileName: source.fileName || '',
            entryNames: Array.isArray(source.entryNames)
                ? [...source.entryNames].sort()
                : []
        })
        let hash = 2166136261
        for (const character of identity) {
            hash ^= character.codePointAt(0)
            hash = Math.imul(hash, 16777619)
        }
        return `${prefix}-${(hash >>> 0).toString(16).padStart(8, '0')}`
    }

    /**
     * Selects and normalizes the extension namespace owned by a source.
     * @param {string} format Source format.
     * @param {unknown} extensions Extension candidates.
     * @param {{ readonly?: boolean, standardBuiltins?: boolean, isTransferred?: boolean }} [options] Extension ownership options.
     * @returns {Record<string, any>} Normalized extension map.
     */
    static extensionForSource(format, extensions, options = {}) {
        if (format === 'circuitjson') return {}
        const candidate = extensions?.[format]
        const hasCandidate = candidate && typeof candidate === 'object'
        if (!hasCandidate) return {}
        if (options.readonly === true && hasCandidate) {
            // This private brand proves the frozen namespace was already
            // captured, bounded, and sealed by this runtime.
            if (
                CircuitJsonExtensionBoundary.owns(extensions) &&
                Object.isFrozen(extensions)
            ) {
                return extensions
            }
            if (
                options.standardBuiltins === true &&
                options.isTransferred === true
            ) {
                return CircuitJsonExtensionBoundary.ownForTransfer(
                    DocumentResult.#normalizedExtension(format, candidate)
                )
            }
            if (options.standardBuiltins === true) {
                return WorkProgress.part(COPY_SHARE, () =>
                    CircuitJsonReadOnlyDocument.copyReadonlyExtensionValue(
                        DocumentResult.#normalizedExtension(format, candidate),
                        null,
                        { standardBuiltins: true }
                    )
                )
            }
            return CircuitJsonReadOnlyDocument.copyReadonlyExtensionValue(
                candidate,
                (snapshot) =>
                    DocumentResult.#normalizedExtension(format, snapshot)
            )
        }
        const cloned = hasCandidate ? cloneSafeValue(candidate, {}) : {}
        return DocumentResult.#normalizedExtension(format, cloned)
    }

    /**
     * Normalizes one already-owned source namespace without another deep copy.
     * @param {string} format Source format.
     * @param {Record<string, any>} namespace Owned mutable namespace.
     * @returns {Record<string, any>} Normalized extension map.
     */
    static #normalizedExtension(format, namespace) {
        const metadata = namespace.$meta || {}
        const fields = { ...namespace }
        delete fields.$meta
        return {
            [format]: {
                $meta: {
                    schema: String(metadata.schema || EXTENSION_SCHEMA),
                    completeness: String(metadata.completeness || 'canonical'),
                    included: Array.isArray(metadata.included)
                        ? metadata.included.map(String)
                        : [],
                    omitted: Array.isArray(metadata.omitted)
                        ? metadata.omitted.map(String)
                        : []
                },
                ...fields
            }
        }
    }

    /**
     * Normalizes document source identity and type.
     * @param {Record<string, any>} fields Document fields.
     * @returns {Record<string, any>} Normalized source.
     */
    static #source(fields) {
        const provided = cloneSafeValue(fields.source, {})
        const fileName = DocumentResult.#fileName(
            provided.fileName || fields.fileName
        )
        const format = String(
            provided.format || fields.format || 'circuitjson'
        ).toLowerCase()
        const suffix = fileName.split('.').pop()
        return {
            ...provided,
            format,
            fileName,
            fileType: String(
                provided.fileType ||
                    fields.fileType ||
                    (suffix && suffix !== fileName ? suffix : 'json')
            ).toLowerCase()
        }
    }

    /**
     * Normalizes path separators without resolving filesystem paths.
     * @param {unknown} fileName File name candidate.
     * @returns {string} Normalized source file name.
     */
    static #fileName(fileName) {
        return String(fileName || '')
            .replaceAll('\\', '/')
            .replace(/^\.\//u, '')
    }
}
