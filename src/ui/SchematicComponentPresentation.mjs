import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'

const GRAPHIC_TYPES = [
    'schematic_line',
    'schematic_rect',
    'schematic_box',
    'schematic_circle',
    'schematic_arc',
    'schematic_path',
    'schematic_image'
]
const TEXT_TYPES = ['schematic_text', 'schematic_table']

/**
 * Knows which schematic components a document draws through its own rows and
 * which of them have a real box.
 */
export class SchematicComponentPresentation {
    #graphicComponentIds
    #textComponentIds
    #boxes = new Map()
    #componentIdsBySource = new Map()

    /**
     * Indexes the component presentation of one selected schematic.
     * @param {{ elementsByType: Map<string, object[]> }} index Schematic index.
     */
    constructor(index) {
        this.#graphicComponentIds = SchematicComponentPresentation.#owners(
            index,
            GRAPHIC_TYPES
        )
        this.#textComponentIds = SchematicComponentPresentation.#owners(
            index,
            TEXT_TYPES
        )
        for (const component of index.elementsByType.get(
            'schematic_component'
        ) || []) {
            const id = SchematicComponentPresentation.#id(
                component.schematic_component_id
            )
            const sourceId = SchematicComponentPresentation.#id(
                component.source_component_id
            )
            this.#addBox(
                'component:' + id,
                component,
                component.size,
                this.needsBody(component)
            )
            if (sourceId) {
                const ids = this.#componentIdsBySource.get(sourceId) || []
                ids.push(id)
                this.#componentIdsBySource.set(sourceId, ids)
            }
        }
        for (const symbol of index.elementsByType.get(
            'schematic_sheet_symbol'
        ) || []) {
            this.#addBox(
                'sheet:' +
                    SchematicComponentPresentation.#id(
                        symbol.schematic_sheet_symbol_id
                    ),
                symbol,
                symbol,
                false
            )
        }
    }

    /**
     * Decides whether the renderer adds a name label to one component.
     *
     * `show_label` always wins. Without it the label stands in for a component
     * that has no drawing of its own. Rows that belong to the component present
     * its name themselves or leave it out on purpose.
     * @param {object} component Schematic component row.
     * @returns {boolean} Whether a generated label is needed.
     */
    needsLabel(component) {
        if (typeof component.show_label === 'boolean') {
            return component.show_label
        }
        const id = SchematicComponentPresentation.#id(
            component.schematic_component_id
        )
        return (
            !this.#graphicComponentIds.has(id) &&
            !this.#textComponentIds.has(id)
        )
    }

    /**
     * Decides whether the renderer draws a box for one component.
     *
     * The box stands in for a component without graphics of its own, unless
     * the component states that it is a box with pins.
     * @param {object} component Schematic component row.
     * @returns {boolean} Whether a generated box is needed.
     */
    needsBody(component) {
        return (
            component.is_box_with_pins === true ||
            !this.#graphicComponentIds.has(
                SchematicComponentPresentation.#id(
                    component.schematic_component_id
                )
            )
        )
    }

    /**
     * Resolves the box a port belongs to.
     * @param {object} port Schematic port row.
     * @param {object | null} sourcePort Linked source port row.
     * @returns {{ center: { x: number, y: number }, isGenerated: boolean } | null} Box with a real size.
     */
    resolve(port, sourcePort) {
        const sheetId = SchematicComponentPresentation.#id(
            port.schematic_sheet_symbol_id
        )
        if (sheetId) return this.#boxes.get('sheet:' + sheetId) || null
        const componentId = SchematicComponentPresentation.#id(
            port.schematic_component_id
        )
        if (componentId) {
            return this.#boxes.get('component:' + componentId) || null
        }
        const ids =
            this.#componentIdsBySource.get(
                SchematicComponentPresentation.#id(
                    sourcePort?.source_component_id
                )
            ) || []
        // Several drawn parts of one source component leave the box open.
        return ids.length === 1
            ? this.#boxes.get('component:' + ids[0]) || null
            : null
    }

    /**
     * Keeps one box with a positive size.
     * @param {string} key Box key.
     * @param {object} element Row with a center.
     * @param {unknown} sizeValue Size candidate.
     * @param {boolean} isGenerated Whether the renderer draws this box itself.
     * @returns {void}
     */
    #addBox(key, element, sizeValue, isGenerated) {
        const center = CircuitJsonUnits.optionalPoint(element.center)
        const size = CircuitJsonUnits.optionalSize(sizeValue)
        if (center && size && size.width > 0 && size.height > 0) {
            this.#boxes.set(key, { center, isGenerated })
        }
    }

    /**
     * Collects the components that own rows of the given types.
     * @param {{ elementsByType: Map<string, object[]> }} index Schematic index.
     * @param {string[]} types Element types.
     * @returns {Set<string>} Schematic component identifiers.
     */
    static #owners(index, types) {
        const ids = new Set()
        for (const type of types) {
            for (const element of index.elementsByType.get(type) || []) {
                const id = SchematicComponentPresentation.#id(
                    element.schematic_component_id
                )
                if (id) ids.add(id)
            }
        }
        return ids
    }

    /**
     * Normalizes one identifier.
     * @param {unknown} value Identifier candidate.
     * @returns {string} Trimmed identifier.
     */
    static #id(value) {
        return String(value ?? '').trim()
    }
}

Object.freeze(SchematicComponentPresentation.prototype)
Object.freeze(SchematicComponentPresentation)
