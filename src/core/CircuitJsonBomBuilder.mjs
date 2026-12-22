import { CircuitJsonBomValue } from './CircuitJsonBomValue.mjs'
import { CircuitJsonSourceMetadata } from './CircuitJsonSourceMetadata.mjs'

/**
 * Builds app-compatible BOM rows from source component elements.
 */
export class CircuitJsonBomBuilder {
    /**
     * Builds grouped BOM rows from a CircuitJSON element array. The kind of a
     * part (`ftype`) is reported as such and stands in for no other column.
     * @param {object[]} circuitJson CircuitJSON model.
     * @returns {object[]}
     */
    static build(circuitJson) {
        const groups = new Map()
        const symbolNames = CircuitJsonBomBuilder.#symbolNames(circuitJson)
        for (const component of circuitJson || []) {
            if (component?.type !== 'source_component') continue
            const designator = CircuitJsonBomBuilder.#designator(component)
            if (!designator) continue

            const metadata =
                CircuitJsonSourceMetadata.normalizeSourceComponent(component)
            const pattern = CircuitJsonBomBuilder.#pattern(component)
            const source =
                CircuitJsonBomBuilder.#source(component) ||
                symbolNames.get(component.source_component_id) ||
                ''
            const key = [
                CircuitJsonBomValue.resolve(component),
                pattern,
                source,
                metadata.supplierPartNumber,
                metadata.sourceFtype
            ].join('\u001f')
            if (!groups.has(key)) {
                groups.set(key, {
                    designators: [],
                    quantity: 0,
                    value: CircuitJsonBomValue.resolve(component),
                    pattern,
                    source,
                    supplierPartNumber: metadata.supplierPartNumber,
                    supplierPartNumbers: metadata.supplierPartNumbers,
                    sourceFtype: metadata.sourceFtype,
                    componentType: metadata.componentType,
                    componentIcon: metadata.componentIcon
                })
            }
            const row = groups.get(key)
            row.designators.push(designator)
            row.quantity = row.designators.length
        }

        return [...groups.values()].map((row) => ({
            ...row,
            designators: row.designators.sort(
                CircuitJsonBomBuilder.#compareDesignators
            )
        }))
    }

    /**
     * Resolves the display designator for one source component.
     * @param {object} component Source component.
     * @returns {string}
     */
    static #designator(component) {
        return String(
            component.name ||
                component.reference ||
                component.designator ||
                component.source_component_id ||
                ''
        ).trim()
    }

    /**
     * Collects the names of the symbols that draw the parts on sheets.
     * @param {object[]} circuitJson CircuitJSON model.
     * @returns {Map<string, string>} Symbol names by source component id.
     */
    static #symbolNames(circuitJson) {
        const names = new Map()
        for (const element of circuitJson || []) {
            if (element?.type !== 'schematic_component') continue
            const id = element.source_component_id
            const name = String(element.symbol_name ?? '').trim()
            // The units of one part are drawn from the same symbol.
            if (id && name && !names.has(id)) names.set(id, name)
        }
        return names
    }

    /**
     * Resolves a footprint/package pattern label.
     * @param {object} component Source component.
     * @returns {string} Empty for a part without a footprint.
     */
    static #pattern(component) {
        return CircuitJsonBomBuilder.#firstText([
            component.footprint,
            component.package,
            component.package_name
        ])
    }

    /**
     * Resolves manufacturer or catalog source text, or else the library entry.
     * @param {object} component Source component.
     * @returns {string}
     */
    static #source(component) {
        return CircuitJsonBomBuilder.#firstText([
            component.manufacturer_part_number,
            component.mpn,
            component.part_number,
            component.supplier_part_number,
            component.library_reference
        ])
    }

    /**
     * Returns the first visible text. Producers write an empty string for
     * something they do not know, so it counts as missing.
     * @param {unknown[]} values Values in order of precedence.
     * @returns {string}
     */
    static #firstText(values) {
        for (const value of values) {
            const text = String(value ?? '').trim()
            if (text) return text
        }
        return ''
    }

    /**
     * Compares designators using natural ordering.
     * @param {string} left Left designator.
     * @param {string} right Right designator.
     * @returns {number}
     */
    static #compareDesignators(left, right) {
        return String(left).localeCompare(String(right), undefined, {
            numeric: true,
            sensitivity: 'base'
        })
    }
}
