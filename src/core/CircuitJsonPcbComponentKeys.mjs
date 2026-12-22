/**
 * Gives every PCB component a key of its own. Boards may hold several parts
 * with one reference, such as logos or unannotated footprints, so the
 * reference alone does not tell which part is meant.
 */
export class CircuitJsonPcbComponentKeys {
    /**
     * Resolves the key and the shown reference of every PCB component. The key
     * is the reference as long as only one component uses it, otherwise the
     * component id. Every key occurs once.
     * @param {object[]} pcbComponents PCB component elements in document order.
     * @param {object[]} [sourceComponents] Source component elements.
     * @returns {{ key: string, reference: string }[]} One entry per PCB component, in the given order.
     */
    static resolve(pcbComponents, sourceComponents = []) {
        const components = Array.isArray(pcbComponents) ? pcbComponents : []
        const sources = new Map(
            (Array.isArray(sourceComponents) ? sourceComponents : []).map(
                (source) => [
                    CircuitJsonPcbComponentKeys.#text(
                        source?.source_component_id
                    ),
                    source
                ]
            )
        )
        const references = components.map((component, index) =>
            CircuitJsonPcbComponentKeys.reference(
                component,
                sources.get(
                    CircuitJsonPcbComponentKeys.#text(
                        component?.source_component_id
                    )
                ),
                index
            )
        )
        const keys = CircuitJsonPcbComponentKeys.distinct(
            references.map((reference, index) => ({
                reference,
                id: components[index]?.pcb_component_id
            }))
        )
        return references.map((reference, index) => ({
            key: keys[index],
            reference
        }))
    }

    /**
     * Resolves the reference that is shown for one PCB component.
     * @param {object | null | undefined} component PCB component element.
     * @param {object | null | undefined} source Its source component element.
     * @param {number} [index] Position of the component.
     * @returns {string}
     */
    static reference(component, source, index = 0) {
        const candidates = [
            source?.name,
            source?.reference,
            source?.designator,
            source?.source_component_id,
            component?.name,
            component?.reference,
            component?.designator,
            component?.pcb_component_id
        ]
        for (const candidate of candidates) {
            const text = CircuitJsonPcbComponentKeys.#text(candidate)
            if (text) return text
        }
        return 'Component ' + (index + 1)
    }

    /**
     * Turns references into keys that occur once each. References used by one
     * part stay as they are and are set aside first, so no id can take them.
     * @param {{ reference: string, id?: unknown }[]} parts Parts in document order.
     * @returns {string[]} One key per part, in the given order.
     */
    static distinct(parts) {
        const counts = new Map()
        for (const { reference } of parts) {
            counts.set(reference, (counts.get(reference) || 0) + 1)
        }
        const taken = new Set(
            [...counts].filter(([, count]) => count === 1).map(([name]) => name)
        )
        const lastNumbers = new Map()

        return parts.map(({ reference, id }) => {
            if (counts.get(reference) === 1) return reference

            const name = CircuitJsonPcbComponentKeys.#text(id) || reference
            let number = lastNumbers.get(name) || 1
            let key = number === 1 ? name : name + '#' + number
            while (taken.has(key)) {
                number += 1
                key = name + '#' + number
            }
            lastNumbers.set(name, number)
            taken.add(key)
            return key
        })
    }

    /**
     * Returns trimmed text for one field.
     * @param {unknown} value Field value.
     * @returns {string}
     */
    static #text(value) {
        return String(value ?? '').trim()
    }
}
