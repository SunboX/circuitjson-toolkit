const TEXT_ACCOUNTING_CHUNK_CHARACTERS = 64 * 1_024
const SHORT_TEXT_CHARACTERS = 256
const STRING_CHAR_CODE_AT = String.prototype.charCodeAt
const STRING_SLICE = String.prototype.slice
const TEXT_ENCODER = new TextEncoder()
const TEXT_ENCODER_ENCODE = TextEncoder.prototype.encode

/**
 * Accounts immutable structured-clone text without one long UTF-8 scan.
 */
export class StructuredCloneTextAccounting {
    /**
     * Measures one string in a single step.
     * @param {string} value Immutable text value.
     * @param {{ bytes: number, label: string, maxBytes: number }} state Shared accounting state.
     * @returns {void}
     */
    static account(value, state) {
        if (state.maxBytes === Number.MAX_SAFE_INTEGER) return
        let length = 0
        if (value.length <= SHORT_TEXT_CHARACTERS) {
            length = StructuredCloneTextAccounting.#shortByteLength(value)
        } else {
            let offset = 0
            while (offset < value.length) {
                const end = StructuredCloneTextAccounting.#chunkEnd(
                    value,
                    offset
                )
                length += StructuredCloneTextAccounting.#encodedLength(
                    value,
                    offset,
                    end
                )
                offset = end
            }
        }
        StructuredCloneTextAccounting.#requireRoom(state, length)
        state.bytes += length
    }

    /**
     * Returns whether a text is short enough to be measured in one step.
     * @param {string} value Immutable text value.
     * @returns {boolean} Whether the text needs no pause.
     */
    static isShort(value) {
        return value.length <= SHORT_TEXT_CHARACTERS
    }

    /**
     * Measures one string across bounded encoding slices.
     * @param {string} value Immutable text value.
     * @param {{ bytes: number, label: string, maxBytes: number }} state Shared accounting state.
     * @param {{ checkpoint: () => Generator<void, void, void>, reserve: (count: number) => void }} operations Traversal operations.
     * @returns {Generator<void, void, void>} Bounded text accounting pass.
     */
    static *reserve(value, state, operations) {
        if (state.maxBytes === Number.MAX_SAFE_INTEGER) return
        if (StructuredCloneTextAccounting.isShort(value)) {
            const length = StructuredCloneTextAccounting.#shortByteLength(value)
            StructuredCloneTextAccounting.#requireRoom(state, length)
            operations.reserve(length)
            return
        }
        let length = 0
        let offset = 0
        while (offset < value.length) {
            const end = StructuredCloneTextAccounting.#chunkEnd(value, offset)
            length += StructuredCloneTextAccounting.#encodedLength(
                value,
                offset,
                end
            )
            StructuredCloneTextAccounting.#requireRoom(state, length)
            offset = end
            if (offset < value.length) yield* operations.checkpoint()
        }
        operations.reserve(length)
    }

    /**
     * Rejects text beyond the byte limit.
     * @param {{ bytes: number, label: string, maxBytes: number }} state Shared accounting state.
     * @param {number} length Additional UTF-8 bytes.
     * @returns {void}
     */
    static #requireRoom(state, length) {
        if (state.bytes + length > state.maxBytes) {
            throw new TypeError(`${state.label} is too large.`)
        }
    }

    /**
     * Finds the end of one encoding chunk without splitting a surrogate pair.
     * @param {string} value Immutable text value.
     * @param {number} offset First character of the chunk.
     * @returns {number} Character after the chunk.
     */
    static #chunkEnd(value, offset) {
        const end = Math.min(
            value.length,
            offset + TEXT_ACCOUNTING_CHUNK_CHARACTERS
        )
        if (end === value.length) return end
        const trailing = Reflect.apply(STRING_CHAR_CODE_AT, value, [end - 1])
        const next = Reflect.apply(STRING_CHAR_CODE_AT, value, [end])
        const splitsPair =
            trailing >= 0xd800 &&
            trailing <= 0xdbff &&
            next >= 0xdc00 &&
            next <= 0xdfff
        return splitsPair ? end - 1 : end
    }

    /**
     * Measures one chunk with the platform encoder.
     * @param {string} value Immutable text value.
     * @param {number} offset First character of the chunk.
     * @param {number} end Character after the chunk.
     * @returns {number} UTF-8 byte length.
     */
    static #encodedLength(value, offset, end) {
        const chunk = Reflect.apply(STRING_SLICE, value, [offset, end])
        return Reflect.apply(TEXT_ENCODER_ENCODE, TEXT_ENCODER, [chunk])
            .byteLength
    }

    /**
     * Counts bounded short text without allocating an encoded byte buffer.
     * Lone surrogates consume the three UTF-8 bytes of a replacement character.
     * @param {string} value Short immutable text.
     * @returns {number} UTF-8 byte length.
     */
    static #shortByteLength(value) {
        let length = 0
        for (let index = 0; index < value.length; index += 1) {
            const code = STRING_CHAR_CODE_AT.call(value, index)
            if (code <= 0x7f) {
                length += 1
            } else if (code <= 0x7ff) {
                length += 2
            } else if (code >= 0xd800 && code <= 0xdbff) {
                const next = STRING_CHAR_CODE_AT.call(value, index + 1)
                if (next >= 0xdc00 && next <= 0xdfff) {
                    length += 4
                    index += 1
                } else {
                    length += 3
                }
            } else {
                length += 3
            }
        }
        return length
    }
}

Object.freeze(StructuredCloneTextAccounting.prototype)
Object.freeze(StructuredCloneTextAccounting)
