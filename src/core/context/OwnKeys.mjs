/**
 * Lists the own keys of inspected containers.
 */
export class OwnKeys {
    /**
     * Returns the same keys as `Reflect.ownKeys`, hidden and symbol keys
     * included. Engines answer the two separate questions from the shape of
     * an ordinary record, which matters for graphs with millions of them.
     * @param {object} value Inspected container.
     * @returns {PropertyKey[]} Own keys, strings before symbols.
     */
    static of(value) {
        const names = Object.getOwnPropertyNames(value)
        const symbols = Object.getOwnPropertySymbols(value)
        return symbols.length === 0 ? names : [...names, ...symbols]
    }
}

Object.freeze(OwnKeys.prototype)
Object.freeze(OwnKeys)
