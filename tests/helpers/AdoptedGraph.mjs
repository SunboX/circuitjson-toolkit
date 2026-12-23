/** Describes adopted graphs for comparisons. */
export class AdoptedGraph {
    /**
     * Describes one adopted graph with everything that a caller can observe:
     * content, order, locks, and the places that hold the same container.
     * @param {unknown} root Adopted graph.
     * @returns {unknown[]} Comparable description.
     */
    static describe(root) {
        const places = new Map()
        const rows = []
        const visit = (value) => {
            if (typeof value !== 'object' || value === null) return value
            if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
                // Protected values are read as copies, so a change stays outside.
                const bytes = new Uint8Array(value.buffer || value)
                return `${value.constructor.name} ${bytes.join(' ')}`
            }
            if (places.has(value)) return `place ${places.get(value)}`
            const place = places.size
            places.set(value, place)
            const row = [place, Array.isArray(value), Object.isFrozen(value)]
            rows.push(row)
            for (const key of Reflect.ownKeys(value)) {
                const { get } = Object.getOwnPropertyDescriptor(value, key)
                if (key === 'length' && Array.isArray(value)) continue
                row.push([key, typeof get, visit(value[key])])
            }
            return `place ${place}`
        }
        return [visit(root), rows]
    }
}
