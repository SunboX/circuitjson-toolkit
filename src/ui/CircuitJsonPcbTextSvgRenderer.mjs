import { CircuitJsonPcbPrimitiveFields } from '../core/CircuitJsonPcbPrimitiveFields.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'

const MIRRORED_ANCHORS = { start: 'end', middle: 'middle', end: 'start' }

/**
 * Renders the texts of a PCB as SVG.
 *
 * Both sides of a board are drawn as seen from the top, but every text is drawn
 * the way it reads on its own side. A text on the bottom that is mirrored as
 * seen from the top is therefore readable, and covers the same area as on the
 * board.
 */
export class CircuitJsonPcbTextSvgRenderer {
    /**
     * Renders one text primitive.
     * @param {object} primitive Text primitive in drawing coordinates.
     * @param {string} className CSS classes of the text.
     * @param {string} attributes Data attributes of the text.
     * @returns {string}
     */
    static render(primitive, className, attributes) {
        const isBottom =
            CircuitJsonPcbPrimitiveFields.side(primitive.source?.layer) ===
            'bottom'
        const isMirrored = CircuitJsonPcbTextSvgRenderer.#isMirrored(
            primitive.source,
            isBottom
        )
        const readsBackwards = isMirrored !== isBottom
        const anchor = CircuitJsonPcbTextSvgRenderer.#anchor(primitive)

        return (
            '<text class="' +
            className +
            '" ' +
            attributes +
            ' x="' +
            CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.x) +
            '" y="' +
            CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.y) +
            '" font-size="' +
            CircuitJsonPcbTextSvgRenderer.#formatNumber(
                primitive.fontSize || 1
            ) +
            '" text-anchor="' +
            // The bottom is seen through the board: turning a text over there
            // must not move it to the other side of its anchor.
            (isBottom ? MIRRORED_ANCHORS[anchor] : anchor) +
            '" dominant-baseline="' +
            CircuitJsonPcbTextSvgRenderer.#baseline(primitive) +
            '"' +
            CircuitJsonPcbTextSvgRenderer.#transform(
                primitive,
                readsBackwards
            ) +
            '>' +
            SafeXmlText.escape(primitive.text) +
            '</text>'
        )
    }

    /**
     * Tells whether a text is mirrored as seen from the top. A row that states
     * it is taken at its word. Without a statement a text can be read from its
     * own side, so on the bottom it is mirrored.
     * @param {object | undefined} row CircuitJSON text row.
     * @param {boolean} isBottom Whether the text is on the bottom.
     * @returns {boolean}
     */
    static #isMirrored(row, isBottom) {
        const stated = row?.is_mirrored ?? row?.is_mirrored_from_top_view
        return typeof stated === 'boolean' ? stated : isBottom
    }

    /**
     * Builds the transform that turns a text and, when it reads backwards on
     * its own side, mirrors it around its anchor.
     * @param {object} primitive Text primitive.
     * @param {boolean} readsBackwards Whether the text is mirrored.
     * @returns {string}
     */
    static #transform(primitive, readsBackwards) {
        const x = CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.x)
        const y = CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.y)
        const rotation = Number(primitive.rotation || 0)
        const steps = []
        if (Number.isFinite(rotation) && rotation !== 0) {
            const angle = CircuitJsonPcbTextSvgRenderer.#formatNumber(rotation)
            steps.push(`rotate(${angle} ${x} ${y})`)
        }
        if (readsBackwards) {
            const xSum = CircuitJsonPcbTextSvgRenderer.#formatNumber(
                Number(primitive.x) * 2
            )
            steps.push(`translate(${xSum} 0) scale(-1 1)`)
        }

        return steps.length ? ` transform="${steps.join(' ')}"` : ''
    }

    /**
     * Resolves the SVG horizontal anchor as the row states it.
     * @param {object} primitive Text primitive.
     * @returns {'start' | 'middle' | 'end'}
     */
    static #anchor(primitive) {
        const tokens = CircuitJsonPcbTextSvgRenderer.#alignment(primitive)
        if (tokens.includes('right') || tokens.includes('end')) return 'end'
        if (tokens.includes('left') || tokens.includes('start')) return 'start'
        return 'middle'
    }

    /**
     * Resolves the SVG vertical baseline.
     * @param {object} primitive Text primitive.
     * @returns {'text-before-edge' | 'central' | 'text-after-edge'}
     */
    static #baseline(primitive) {
        const tokens = CircuitJsonPcbTextSvgRenderer.#alignment(primitive)
        if (tokens.includes('top')) return 'text-before-edge'
        if (tokens.includes('bottom')) return 'text-after-edge'
        return 'central'
    }

    /**
     * Splits the alignment of a text into its words.
     * @param {object} primitive Text primitive.
     * @returns {string[]}
     */
    static #alignment(primitive) {
        return String(
            primitive.anchorAlignment || primitive.anchor_alignment || ''
        )
            .toLowerCase()
            .split(/[^a-z0-9]+/u)
            .filter(Boolean)
    }

    /**
     * Formats one SVG number.
     * @param {number} value Number.
     * @returns {string}
     */
    static #formatNumber(value) {
        const number = Number(value)
        return Number.isFinite(number)
            ? Number(number.toFixed(6)).toString()
            : '0'
    }
}
