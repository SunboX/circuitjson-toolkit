import { CircuitJsonPcbPrimitiveFields } from '../core/CircuitJsonPcbPrimitiveFields.mjs'
import { CircuitJsonPcbTextPrimitiveModel } from '../core/CircuitJsonPcbTextPrimitiveModel.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'

const MIRRORED_ANCHORS = { start: 'end', middle: 'middle', end: 'start' }

// Height of capital letters in a font of size 1, as common for sans-serif fonts.
const CAPITAL_HEIGHT = 0.7
// Programs that state the height of their letters align whole lines: their
// lines reach a little below the letters. Counted in letter heights.
const LINE_HEIGHT = 1.17
const BASE_LINE = 1.04
const LINE_SHARES = {
    'text-before-edge': 0,
    central: 0.5,
    'text-after-edge': 1
}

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
        const layout = CircuitJsonPcbTextSvgRenderer.#layout(primitive)

        return (
            '<text class="' +
            className +
            '" ' +
            attributes +
            ' x="' +
            CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.x) +
            '" y="' +
            CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.y) +
            layout.offset +
            '" font-size="' +
            CircuitJsonPcbTextSvgRenderer.#formatNumber(layout.fontSize) +
            '" text-anchor="' +
            // The bottom is seen through the board: turning a text over there
            // must not move it to the other side of its anchor.
            (isBottom ? MIRRORED_ANCHORS[anchor] : anchor) +
            '" dominant-baseline="' +
            layout.baseline +
            '"' +
            CircuitJsonPcbTextSvgRenderer.#transform(
                primitive,
                readsBackwards
            ) +
            '>' +
            layout.content +
            '</text>'
        )
    }

    /**
     * Resolves how the lines of a text stand at its place. A row that states
     * the height of its letters gets letters of that height, whatever the font.
     * @param {object} primitive Text primitive.
     * @returns {{ fontSize: number, baseline: string, offset: string, content: string }}
     */
    static #layout(primitive) {
        const lines = CircuitJsonPcbTextPrimitiveModel.lines(primitive.text)
        const letterHeight = Number(primitive.letterHeight) || 0
        const fontSize = letterHeight
            ? letterHeight / CAPITAL_HEIGHT
            : primitive.fontSize || 1
        const baseline = CircuitJsonPcbTextSvgRenderer.#baseline(primitive)
        const share = LINE_SHARES[baseline]
        const pitch = fontSize * CircuitJsonPcbTextPrimitiveModel.linePitch
        const first =
            letterHeight * (BASE_LINE - LINE_HEIGHT * share) -
            pitch * (lines.length - 1) * share

        return {
            fontSize,
            baseline: letterHeight ? 'alphabetic' : baseline,
            offset: first
                ? '" dy="' + CircuitJsonPcbTextSvgRenderer.#formatNumber(first)
                : '',
            content: CircuitJsonPcbTextSvgRenderer.#content(
                lines,
                CircuitJsonPcbTextSvgRenderer.#formatNumber(primitive.x),
                pitch
            )
        }
    }

    /**
     * Renders the lines of a text. An empty line has no letters that could
     * move on, so the next one takes its step as well.
     * @param {string[]} lines Lines.
     * @param {string} x Horizontal place of every line.
     * @param {number} pitch Distance between two lines.
     * @returns {string}
     */
    static #content(lines, x, pitch) {
        let steps = 0
        return lines
            .map((line, index) => {
                if (index) steps += 1
                if (!index) return SafeXmlText.escape(line)
                if (!line) return ''
                const dy = CircuitJsonPcbTextSvgRenderer.#formatNumber(
                    pitch * steps
                )
                steps = 0
                return `<tspan x="${x}" dy="${dy}">${SafeXmlText.escape(line)}</tspan>`
            })
            .join('')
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
     * Builds the transform that turns a text, gives its letters their width,
     * and, when it reads backwards on its own side, mirrors it around its
     * anchor.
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
        const stretch = primitive.letterHeight
            ? primitive.letterWidth / primitive.letterHeight
            : 1
        const scale = readsBackwards ? -stretch : stretch
        if (scale !== 1) {
            const shift = CircuitJsonPcbTextSvgRenderer.#formatNumber(
                Number(primitive.x) * (1 - scale)
            )
            steps.push(
                `translate(${shift} 0) scale(${CircuitJsonPcbTextSvgRenderer.#formatNumber(scale)} 1)`
            )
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
