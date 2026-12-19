import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'

const SIZED_TEXT_TYPES = [
    'schematic_text',
    'schematic_net_label',
    'schematic_table_cell'
]
const LEGACY_SCALE = Object.freeze({
    canonical: false,
    labelSize: 1,
    strokeWidth: 0,
    terminalRadius: 0.35,
    terminalGap: 0.7,
    junctionRadius: 0,
    probeRadius: 0.45,
    probeGap: 0.65,
    debugPointRadius: 0.25,
    diagnosticRadius: 0.45
})

/**
 * Derives the sizes one schematic drawing leaves open from the sizes it states.
 *
 * CircuitJSON fixes no physical scale for schematics: one document spaces its
 * pins 0.2 units apart, another one 10. Labels, markers, and strokes without
 * an authored size therefore follow the typical text height of the sheet.
 */
export class SchematicDrawingScale {
    /**
     * Returns the fixed sizes of the direct legacy renderer entry.
     * @returns {Readonly<Record<string, number | boolean>>} Legacy scale.
     */
    static legacy() {
        return LEGACY_SCALE
    }

    /**
     * Resolves the scale of one selected canonical schematic.
     * @param {{ elementsByType: Map<string, object[]> }} index Selected schematic index.
     * @param {Map<string, object>} sourcePorts Source-port lookup.
     * @returns {Readonly<Record<string, number | boolean>>} Drawing scale.
     */
    static resolve(index, sourcePorts) {
        const labelSize = SchematicDrawingScale.#labelSize(
            SchematicDrawingScale.#typicalTextSize(index),
            SchematicDrawingScale.#portPitch(index, sourcePorts)
        )
        return Object.freeze({
            canonical: true,
            labelSize,
            strokeWidth: labelSize * 0.1,
            terminalRadius: labelSize * 0.12,
            terminalGap: labelSize * 0.5,
            junctionRadius: labelSize * 0.25,
            probeRadius: labelSize * 0.45,
            probeGap: labelSize * 0.65,
            debugPointRadius: labelSize * 0.25,
            diagnosticRadius: labelSize * 0.45
        })
    }

    /**
     * Balances the typical text height against the distance between ports.
     * Labels of neighboring ports must not cover each other, yet they never
     * fall below half the height of the texts around them.
     * @param {number | null} textSize Typical authored text height.
     * @param {number | null} pitch Typical distance between neighboring ports.
     * @returns {number} Label height.
     */
    static #labelSize(textSize, pitch) {
        if (textSize === null) {
            // The CircuitJSON defaults pair a text height of 0.18 with a pin
            // spacing of 0.2.
            return pitch === null ? 1 : pitch * 0.9
        }
        if (pitch === null) return textSize
        return Math.min(textSize, Math.max(pitch, textSize / 2))
    }

    /**
     * Resolves the median authored height of all visible texts.
     * @param {{ elementsByType: Map<string, object[]> }} index Schematic index.
     * @returns {number | null} Text height.
     */
    static #typicalTextSize(index) {
        const sizes = []
        for (const type of SIZED_TEXT_TYPES) {
            for (const element of index.elementsByType.get(type) || []) {
                const size = CircuitJsonUnits.optionalLength(element.font_size)
                if (size !== null && size > 0 && element.text) sizes.push(size)
            }
        }
        return SchematicDrawingScale.#median(sizes)
    }

    /**
     * Resolves the median distance between neighboring ports on one side.
     * @param {{ elementsByType: Map<string, object[]> }} index Schematic index.
     * @param {Map<string, object>} sourcePorts Source-port lookup.
     * @returns {number | null} Port distance.
     */
    static #portPitch(index, sourcePorts) {
        const sides = new Map()
        for (const port of index.elementsByType.get('schematic_port') || []) {
            const center = CircuitJsonUnits.optionalPoint(port.center)
            const side = String(
                port.side_of_component || port.facing_direction || ''
            )
            if (!center || !side) continue
            const vertical = side === 'left' || side === 'right'
            const owner =
                port.schematic_sheet_symbol_id ||
                port.schematic_component_id ||
                sourcePorts.get(String(port.source_port_id || ''))
                    ?.source_component_id ||
                ''
            const key = JSON.stringify([
                owner,
                side,
                vertical ? center.x : center.y
            ])
            const positions = sides.get(key) || []
            positions.push(vertical ? center.y : center.x)
            sides.set(key, positions)
        }
        const steps = []
        for (const positions of sides.values()) {
            positions.sort((left, right) => left - right)
            for (let index = 1; index < positions.length; index += 1) {
                const step = positions[index] - positions[index - 1]
                if (step > 1e-6) steps.push(step)
            }
        }
        return SchematicDrawingScale.#median(steps)
    }

    /**
     * Resolves the lower median of finite numbers.
     * @param {number[]} values Numbers.
     * @returns {number | null} Median or null without values.
     */
    static #median(values) {
        if (!values.length) return null
        values.sort((left, right) => left - right)
        return values[Math.floor((values.length - 1) / 2)]
    }
}
