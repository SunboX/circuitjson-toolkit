import { CircuitJsonIndexer } from './CircuitJsonIndexer.mjs'
import { CircuitJsonPcbPadOutline } from './CircuitJsonPcbPadOutline.mjs'
import { CircuitJsonLegacyNormalizer } from './context/CircuitJsonLegacyNormalizer.mjs'
import { CircuitJsonRowAxis } from './context/CircuitJsonRowAxis.mjs'

/**
 * Builds PCB primitive element indexes with a tolerant local fallback.
 */
export class CircuitJsonPcbPrimitiveIndex {
    /**
     * Returns element rows from an array or wrapper object.
     * @param {object | object[]} documentModel Parsed document model.
     * @returns {object[]}
     */
    static rows(documentModel) {
        if (Array.isArray(documentModel)) {
            return CircuitJsonPcbPrimitiveIndex.#elementSlots(documentModel)
        }
        if (!documentModel || typeof documentModel !== 'object') return []
        let descriptors
        try {
            descriptors = Object.getOwnPropertyDescriptors(documentModel)
        } catch {
            return []
        }
        for (const field of ['elements', 'circuitJson']) {
            const descriptor = descriptors[field]
            if (
                descriptor &&
                Object.hasOwn(descriptor, 'value') &&
                Array.isArray(descriptor.value)
            ) {
                return CircuitJsonPcbPrimitiveIndex.#elementSlots(
                    descriptor.value
                )
            }
        }
        return []
    }

    /**
     * Returns an exact dense element array, dropping only legacy root metadata.
     * @param {object[]} model Element-array or legacy hybrid-array candidate.
     * @returns {object[]} Original exact array or intrinsic dense slot copy.
     */
    static #elementSlots(model) {
        let prototype
        let descriptors
        try {
            prototype = Object.getPrototypeOf(model)
            descriptors = Object.getOwnPropertyDescriptors(model)
        } catch {
            return model
        }
        const lengthDescriptor = descriptors.length
        const length =
            lengthDescriptor && Object.hasOwn(lengthDescriptor, 'value')
                ? lengthDescriptor.value
                : null
        if (
            prototype !== Array.prototype ||
            !Number.isSafeInteger(length) ||
            length < 0
        ) {
            return model
        }
        const slots = new Array(length)
        for (let index = 0; index < length; index += 1) {
            const descriptor = descriptors[String(index)]
            if (
                !descriptor ||
                !Object.hasOwn(descriptor, 'value') ||
                descriptor.enumerable !== true
            ) {
                return model
            }
            slots[index] = descriptor.value
        }
        return Reflect.ownKeys(descriptors).length === length + 1
            ? model
            : slots
    }

    /**
     * Returns the index of a prepared document. Its rows are checked and
     * read-only already, so that neither has to be repeated.
     * @param {import('./context/CircuitJsonDocumentContext.mjs').CircuitJsonDocumentContext} context Prepared context.
     * @param {{ connectivity?: boolean }} [options] Whether the connections of the source traces and the diagnostics are needed, too.
     * @returns {{ elements: object[], elementsByType: Map<string, object[]>, sourceComponentById: Map<string, object>, pcbComponentById: Map<string, object>, sourceTraceConnectivity?: Map<string, object>, diagnostics?: object[] }}
     */
    static ofContext(context, options = {}) {
        const index = context.getIndex('elements')
        if (CircuitJsonPcbPrimitiveIndex.#hasEarlierOutlines(index)) {
            return CircuitJsonPcbPrimitiveIndex.build(context.model)
        }
        return options.connectivity === true
            ? { ...index, ...context.getIndex('connectivity') }
            : index
    }

    /**
     * Builds an element index while tolerating newer drawable row types.
     * @param {object[]} rows CircuitJSON elements.
     * @returns {{ elements: object[], elementsByType: Map<string, object[]>, sourceComponentById: Map<string, object>, pcbComponentById: Map<string, object> }}
     */
    static build(rows) {
        const elements = CircuitJsonPcbPadOutline.canonicalRows(rows, {
            format: CircuitJsonRowAxis.ownData(rows, 'sourceFormat')
        })
        try {
            return CircuitJsonIndexer.index(elements)
        } catch (error) {
            const normalized = CircuitJsonLegacyNormalizer.normalize(elements)
            if (normalized === elements) {
                if (CircuitJsonPcbPrimitiveIndex.#isUnknownTypeError(error)) {
                    return CircuitJsonPcbPrimitiveIndex.#localIndex(elements)
                }
                throw error
            }
            try {
                return CircuitJsonIndexer.index(normalized)
            } catch (normalizedError) {
                if (
                    CircuitJsonPcbPrimitiveIndex.#isUnknownTypeError(
                        normalizedError
                    )
                ) {
                    return CircuitJsonPcbPrimitiveIndex.#localIndex(normalized)
                }
                throw normalizedError
            }
        }
    }

    /**
     * Tells whether drilled pads still count their outlines from the board.
     * This depends on the program that wrote them, which another row names.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @returns {boolean}
     */
    static #hasEarlierOutlines(index) {
        const rows = ['source_project_metadata', 'pcb_plated_hole'].flatMap(
            (type) => index.elementsByType.get(type) || []
        )
        return CircuitJsonPcbPadOutline.canonicalRows(rows) !== rows
    }

    /**
     * Returns true when a validator error is limited to a newer type name.
     * @param {unknown} error Candidate error.
     * @returns {boolean}
     */
    static #isUnknownTypeError(error) {
        return /Unsupported CircuitJSON element type:/u.test(
            String(error?.message || '')
        )
    }

    /**
     * Builds the subset of index data required by PCB primitive projection.
     * @param {object[]} elements CircuitJSON elements.
     * @returns {{ elements: object[], elementsByType: Map<string, object[]>, sourceComponentById: Map<string, object>, pcbComponentById: Map<string, object> }}
     */
    static #localIndex(elements) {
        const index = {
            elements,
            elementsByType: new Map(),
            sourceComponentById: new Map(),
            pcbComponentById: new Map()
        }

        for (const element of elements) {
            const type = String(element?.type || '')
            if (!index.elementsByType.has(type)) {
                index.elementsByType.set(type, [])
            }
            index.elementsByType.get(type).push(element)

            const id = CircuitJsonIndexer.getElementId(element)
            if (type === 'source_component' && id) {
                index.sourceComponentById.set(id, element)
            }
            if (type === 'pcb_component' && id) {
                index.pcbComponentById.set(id, element)
            }
        }

        return index
    }
}
