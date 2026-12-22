/**
 * Merges compiled circuit-json contracts of several versions into one that
 * accepts every element any of them accepts.
 *
 * Files carry no version of the format, and files written between two versions
 * mix the rules of both. A field is therefore checked as far as all versions
 * define it: it is required only if all require it, and a field one version
 * does not know may hold anything, because that version accepts it that way.
 */
export class CircuitJsonUpstreamContractMerger {
    /**
     * Merges the current contract with one earlier contract.
     * @param {Record<string, any>} current Compiled current contract.
     * @param {Record<string, any>} earlier Compiled earlier contract.
     * @returns {Record<string, any>} Contract that accepts the elements of both.
     */
    static merge(current, earlier) {
        const elementTypes = CircuitJsonUpstreamContractMerger.#names(
            current.elementTypes,
            earlier.elementTypes
        )
        const schemas = {}
        for (const type of elementTypes) {
            const schema = current.schemas[type]
            const earlierSchema = earlier.schemas[type]
            schemas[type] =
                schema && earlierSchema
                    ? CircuitJsonUpstreamContractMerger.#join(
                          schema,
                          earlierSchema
                      )
                    : (schema ?? earlierSchema)
        }
        const variantSets = {}
        for (const name of CircuitJsonUpstreamContractMerger.#names(
            Object.keys(current.variantSets),
            Object.keys(earlier.variantSets)
        )) {
            variantSets[name] = CircuitJsonUpstreamContractMerger.#names(
                current.variantSets[name] ?? [],
                earlier.variantSets[name] ?? []
            )
        }
        return {
            schema: current.schema,
            elementTypes,
            schemas,
            defaultIdFields: current.defaultIdFields,
            idFieldExceptions: CircuitJsonUpstreamContractMerger.#names(
                current.idFieldExceptions,
                earlier.idFieldExceptions
            ),
            variantSets,
            uncheckedRules: CircuitJsonUpstreamContractMerger.#names(
                current.uncheckedRules,
                earlier.uncheckedRules
            ),
            statistics: {
                elementTypeCount: elementTypes.length,
                schemaVariantCount: Object.values(schemas).reduce(
                    (count, schema) =>
                        count + (schema[0] === 'u' ? schema.length - 1 : 1),
                    0
                )
            }
        }
    }

    /**
     * Joins two lists without duplicates in sorted order.
     * @param {string[]} left First list.
     * @param {string[]} right Second list.
     * @returns {string[]} Sorted joined list.
     */
    static #names(left, right) {
        return [...new Set([...left, ...right])].sort()
    }

    /**
     * Compares two compiled nodes.
     * @param {any} left First node.
     * @param {any} right Second node.
     * @returns {boolean} Whether both describe the same rule.
     */
    static #same(left, right) {
        return JSON.stringify(left) === JSON.stringify(right)
    }

    /**
     * Joins two compiled nodes into one that accepts the values of both.
     * @param {any} left First node.
     * @param {any} right Second node.
     * @returns {any} Joined node.
     */
    static #join(left, right) {
        const join = CircuitJsonUpstreamContractMerger.#join
        if (CircuitJsonUpstreamContractMerger.#same(left, right)) return left
        if (left === 'a' || right === 'a') return 'a'
        if (left === 'x') return right
        if (right === 'x') return left
        for (const wrapper of ['?', '0']) {
            if (left[0] === wrapper || right[0] === wrapper) {
                return [
                    wrapper,
                    join(
                        left[0] === wrapper ? left[1] : left,
                        right[0] === wrapper ? right[1] : right
                    )
                ]
            }
        }
        const values = [left, right].map((node) =>
            node[0] === 'e' ? node[1] : node[0] === 'l' ? [node[1]] : null
        )
        if (values[0] && values[1]) {
            return ['e', [...new Set([...values[0], ...values[1]])]]
        }
        for (const primitive of ['s', 'n']) {
            // The checked form of a primitive is an array with the same tag.
            if (
                left[0] === primitive &&
                right[0] === primitive &&
                (left === primitive || right === primitive)
            ) {
                return primitive
            }
        }
        // A pipeline accepts only values its own input accepts.
        for (const [node, other] of [
            [left, right],
            [right, left]
        ]) {
            if (
                node[0] === 'P' &&
                CircuitJsonUpstreamContractMerger.#same(node[1], other)
            ) {
                return other
            }
        }
        if (left[0] === 'u' || right[0] === 'u') {
            return CircuitJsonUpstreamContractMerger.#joinUnions(left, right)
        }
        if (left[0] !== right[0]) return ['u', left, right]
        switch (left[0]) {
            case 'o':
                return CircuitJsonUpstreamContractMerger.#joinObjects(
                    left,
                    right
                )
            case 'r':
                return ['r', join(left[1], right[1]), join(left[2], right[2])]
            case 'A':
                return [
                    'A',
                    join(left[1], right[1]),
                    CircuitJsonUpstreamContractMerger.#limit(
                        Math.min,
                        left[2],
                        right[2]
                    ),
                    CircuitJsonUpstreamContractMerger.#limit(
                        Math.max,
                        left[3],
                        right[3]
                    )
                ]
            case 't':
                return left[1].length === right[1].length
                    ? [
                          't',
                          left[1].map((item, index) =>
                              join(item, right[1][index])
                          )
                      ]
                    : ['u', left, right]
            case 'c':
                return left[1] === right[1]
                    ? ['c', left[1], join(left[2], right[2])]
                    : ['u', left, right]
            default:
                return ['u', left, right]
        }
    }

    /**
     * Joins one array limit; a missing limit on either side wins.
     * @param {(left: number, right: number) => number} pick Limit selection.
     * @param {number | null} left First limit.
     * @param {number | null} right Second limit.
     * @returns {number | null} Joined limit.
     */
    static #limit(pick, left, right) {
        return left === null || right === null ? null : pick(left, right)
    }

    /**
     * Joins two objects over the fields that both define.
     * @param {any[]} left First object node.
     * @param {any[]} right Second object node.
     * @returns {any[]} Joined object node.
     */
    static #joinObjects(left, right) {
        const properties = {}
        for (const key of Object.keys(left[1])) {
            if (!Object.hasOwn(right[1], key)) continue
            properties[key] = CircuitJsonUpstreamContractMerger.#join(
                left[1][key],
                right[1][key]
            )
        }
        return ['o', properties]
    }

    /**
     * Joins the variants of two unions. Variants with the same fixed values
     * are one variant in two versions and are joined with each other.
     * @param {any[]} left First node.
     * @param {any[]} right Second node.
     * @returns {any} Joined node.
     */
    static #joinUnions(left, right) {
        const lists = [left, right].map((node) =>
            CircuitJsonUpstreamContractMerger.#variants(node)
        )
        const joined = []
        const remaining = [...lists[1]]
        for (const variant of lists[0]) {
            const key = CircuitJsonUpstreamContractMerger.#fixedValues(variant)
            const partners = remaining.filter(
                (candidate) =>
                    CircuitJsonUpstreamContractMerger.#fixedValues(
                        candidate
                    ) === key
            )
            const siblings = lists[0].filter(
                (candidate) =>
                    CircuitJsonUpstreamContractMerger.#fixedValues(
                        candidate
                    ) === key
            )
            if (partners.length === 1 && siblings.length === 1) {
                remaining.splice(remaining.indexOf(partners[0]), 1)
                joined.push(
                    CircuitJsonUpstreamContractMerger.#join(
                        variant,
                        partners[0]
                    )
                )
            } else {
                joined.push(variant)
            }
        }
        const variants = new Map(
            [...joined, ...remaining].map((node) => [
                JSON.stringify(node),
                node
            ])
        )
        return variants.size === 1
            ? [...variants.values()][0]
            : ['u', ...variants.values()]
    }

    /**
     * Lists the variants of a node through nested unions.
     * @param {any} node Compiled node.
     * @returns {any[]} Variants, or the node itself.
     */
    static #variants(node) {
        return node[0] === 'u'
            ? node
                  .slice(1)
                  .flatMap((variant) =>
                      CircuitJsonUpstreamContractMerger.#variants(variant)
                  )
            : [node]
    }

    /**
     * Describes a variant by its tag and the values it fixes.
     * @param {any} node Compiled node.
     * @returns {string} Comparable description.
     */
    static #fixedValues(node) {
        if (node[0] === 'e') return 'enumeration'
        const object = node[0] === 'c' ? node[2] : node
        if (object[0] !== 'o') return JSON.stringify(node)
        return JSON.stringify([
            node[0] === 'c' ? node[1] : '',
            ...Object.entries(object[1])
                .filter(([, field]) => field[0] === 'l')
                .sort(([left], [right]) => (left < right ? -1 : 1))
        ])
    }
}
