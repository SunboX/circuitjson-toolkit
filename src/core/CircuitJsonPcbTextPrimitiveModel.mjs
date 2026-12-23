import { CircuitJsonCopperLayers } from './CircuitJsonCopperLayers.mjs'
import { CircuitJsonIndexer } from './CircuitJsonIndexer.mjs'
import { CircuitJsonPcbDrawingStyle } from './CircuitJsonPcbDrawingStyle.mjs'
import { CircuitJsonPcbPrimitiveFields } from './CircuitJsonPcbPrimitiveFields.mjs'
import { CircuitJsonPcbPrimitiveGeometry } from './CircuitJsonPcbPrimitiveGeometry.mjs'
import { CircuitJsonUnits } from './CircuitJsonUnits.mjs'

const NOTE_TYPE = 'pcb_note_text'
const SILKSCREEN_NAME = /silk|overlay/iu
const OUTER_COPPER_NAME =
    /^(?:[fb]\.cu|(?:top|bottom) layer|(?:front|back|top|bottom) copper)$/iu
const LINE_BREAK = /\r\n|\r|\n/u
// Distance between the base lines of two lines in a font of size 1.
const LINE_PITCH = 1.127

/**
 * Reads the text rows of a board into primitives. All row types share it, so
 * that texts of parts and texts of the board itself look alike.
 */
export class CircuitJsonPcbTextPrimitiveModel {
    /**
     * Builds the primitive of one text.
     * @param {object} element Text row.
     * @param {Map<string, object>} componentsByPcbId Component lookup.
     * @returns {object | null} Primitive, or nothing for a hidden text and one without a place.
     */
    static build(element, componentsByPcbId) {
        const center =
            CircuitJsonPcbPrimitiveFields.center(element) ||
            CircuitJsonPcbPrimitiveFields.point(element.anchor_position)
        if (!center || element.is_hidden === true) return null

        const kind = CircuitJsonPcbTextPrimitiveModel.#kind(element)
        const text = String(element.text || '')
        const fontSize = CircuitJsonUnits.length(
            element.font_size ?? element.fontSize ?? element.height,
            1
        )
        return {
            id: CircuitJsonIndexer.getElementId(element),
            kind,
            text,
            x: center.x,
            y: center.y,
            fontSize,
            ...CircuitJsonPcbTextPrimitiveModel.#letterSize(element),
            // Notes know fewer alignments than their source files.
            anchorAlignment: String(
                element.source_anchor_alignment ||
                    element.anchor_alignment ||
                    element.anchorAlignment ||
                    ''
            ).trim(),
            isKnockout:
                element.is_knockout === true || element.isKnockout === true,
            rotation: CircuitJsonUnits.angle(element.ccw_rotation, 0),
            bounds: CircuitJsonPcbTextPrimitiveModel.#bounds(
                center,
                text,
                fontSize
            ),
            layer: CircuitJsonPcbTextPrimitiveModel.#layer(element, kind),
            component: componentsByPcbId.get(
                String(element.pcb_component_id || '').trim()
            ),
            netName: CircuitJsonPcbPrimitiveFields.netName(element, null),
            anchors: [{ point: center }],
            ...CircuitJsonPcbDrawingStyle.fromElement(element),
            source: element
        }
    }

    /**
     * Splits a text into its lines.
     * @param {unknown} text Text of a row.
     * @returns {string[]} At least one line.
     */
    static lines(text) {
        return String(text ?? '').split(LINE_BREAK)
    }

    /**
     * Returns the distance between the base lines of two lines.
     * @returns {number} Share of the font size.
     */
    static get linePitch() {
        return LINE_PITCH
    }

    /**
     * Resolves what a text is on the board. Notes are the texts that belong to
     * no other type, so their source layer tells more than their type.
     * @param {object} element Text row.
     * @returns {'copper-text' | 'fabrication' | 'note' | 'silkscreen_text'}
     */
    static #kind(element) {
        if (element.type === 'pcb_copper_text') return 'copper-text'
        if (element.type === 'pcb_fabrication_note_text') return 'fabrication'
        if (element.type !== NOTE_TYPE) return 'silkscreen_text'

        const name = CircuitJsonPcbTextPrimitiveModel.#sourceLayer(element)
        if (SILKSCREEN_NAME.test(name)) return 'silkscreen_text'
        return OUTER_COPPER_NAME.test(name) ||
            CircuitJsonCopperLayers.innerName(name)
            ? 'copper-text'
            : 'note'
    }

    /**
     * Resolves the drawing layer of a text.
     * @param {object} element Text row.
     * @param {string} kind Primitive kind.
     * @returns {string}
     */
    static #layer(element, kind) {
        const layer = CircuitJsonPcbPrimitiveFields.layer(element.layer)
        if (kind === 'note') return layer || 'top_fabrication'
        if (kind === 'copper-text') {
            // Notes can only name a side, also for a text inside of the board.
            return (
                (element.type === NOTE_TYPE &&
                    CircuitJsonCopperLayers.innerName(
                        CircuitJsonPcbTextPrimitiveModel.#sourceLayer(element)
                    )) ||
                layer
            )
        }
        return (
            (CircuitJsonPcbPrimitiveFields.side(layer) || 'top') +
            (kind === 'fabrication' ? '_fabrication' : '_silkscreen')
        )
    }

    /**
     * Reads the name of the layer in the source file.
     * @param {object} element Text row.
     * @returns {string}
     */
    static #sourceLayer(element) {
        return String(element.source_layer ?? '').trim()
    }

    /**
     * Reads the size of the capital letters. Rows state it only when it is
     * known exactly, while `font_size` alone is the size of a font.
     * @param {object} element Text row.
     * @returns {{ letterHeight?: number, letterWidth?: number }}
     */
    static #letterSize(element) {
        const letterHeight = CircuitJsonUnits.optionalLength(
            element.font_height
        )
        if (!(letterHeight > 0)) return {}
        const letterWidth = CircuitJsonUnits.optionalLength(element.font_width)
        return {
            letterHeight,
            letterWidth: letterWidth > 0 ? letterWidth : letterHeight
        }
    }

    /**
     * Estimates the area of a text around its place.
     * @param {{ x: number, y: number }} center Place of the text.
     * @param {string} text Text.
     * @param {number} fontSize Font size.
     * @returns {object}
     */
    static #bounds(center, text, fontSize) {
        const lines = CircuitJsonPcbTextPrimitiveModel.lines(text)
        const length = Math.max(...lines.map((line) => line.length))
        return CircuitJsonPcbPrimitiveGeometry.centerBounds(
            center,
            Math.max(length * fontSize * 0.6, fontSize),
            fontSize * (1 + (lines.length - 1) * LINE_PITCH)
        )
    }
}

Object.freeze(CircuitJsonPcbTextPrimitiveModel.prototype)
Object.freeze(CircuitJsonPcbTextPrimitiveModel)
