import { CircuitJsonPcbPrimitiveFields } from './CircuitJsonPcbPrimitiveFields.mjs'

/** Categories by the kind of a primitive. Other kinds go by their own name. */
const KINDS = new Map([
    ['board', 'page'],
    ['cutout', 'page'],
    ['pad', 'pads'],
    ['track', 'tracks'],
    ['via', 'vias'],
    ['zone', 'zones'],
    ['copper-text', 'footprint-text'],
    ['copper_text', 'footprint-text'],
    ['silkscreen_text', 'silkscreen'],
    ['silkscreen_line', 'silkscreen'],
    ['note', 'fabrication'],
    ['dimension', 'fabrication'],
    ['courtyard', 'courtyards'],
    ['keepout', 'keepouts'],
    ['ratsnest', 'rats-nest']
])

/** Kinds of copper. Their row can tell that they are part of something else. */
const COPPER_KINDS = new Set(['pad', 'track', 'via', 'zone'])

/** Kinds of drawings that any layer can hold, which their row names. */
const DOCUMENTATION_KINDS = new Set(['note', 'dimension', 'fabrication'])

/** Kinds of drawings that can be a filled area. */
const ARTWORK_KINDS = new Set(['note', 'fabrication', 'silkscreen'])

/** Categories by the name of the layer that a drawing states as its source. */
const SOURCE_LAYERS = [
    [/silk|overlay/iu, 'silkscreen'],
    [/paste/iu, 'solder-paste'],
    [/mask/iu, 'solder-mask'],
    [/courtyard|crtyd/iu, 'courtyards']
]

/** Copper that is wider than its hole by less than this is none. */
const SMALLEST_RING = 1e-6

/**
 * Tells which categories of board objects a primitive belongs to. A host hides
 * and fades these categories, so hit tests, area selection, and the drawing all
 * read them here.
 *
 * A primitive can belong to several ones. A text of a part on the silkscreen
 * belongs to the parts of its side, to the silkscreen, and to the texts. It is
 * hidden as soon as one of them is.
 */
export class PcbObjectCategories {
    /**
     * Lists the categories of a primitive.
     * @param {object} primitive Prepared PCB primitive.
     * @returns {string[]} One category at least.
     */
    static of(primitive) {
        const { kind } = primitive
        const categories = PcbObjectCategories.#ofPart(primitive)
        if (COPPER_KINDS.has(kind)) {
            categories.push(PcbObjectCategories.#copper(primitive))
            return categories
        }

        const layer = PcbObjectCategories.#layer(primitive)
        categories.push(layer)
        if (
            ARTWORK_KINDS.has(kind) &&
            primitive.source?.source_type === 'zone'
        ) {
            categories.push('zones')
        }
        // The letters of a dimension are a part of it.
        if (
            primitive.text !== undefined &&
            kind !== 'dimension' &&
            layer !== 'footprint-text'
        ) {
            categories.push('footprint-text')
        }
        return categories
    }

    /**
     * Lists the categories of a drilled primitive by the shapes that draw it. A
     * hole lies on copper, which would shine through if both faded one by one.
     * So the group of a drilled pad belongs to the categories of the pad, and
     * the hole in it to `holes` on top of that.
     *
     * A via of the board has no category besides its own, and that one leaves
     * the hole as it is. There can be thousands of them, and browsers draw
     * single shapes much faster than groups that fade.
     * @param {object} primitive Drilled primitive.
     * @returns {{ group: string[], ring: string[], hole: string[] }}
     */
    static ofDrilled(primitive) {
        const own = PcbObjectCategories.of(primitive)
        if (own.length === 1 && own[0] === 'vias') {
            return { group: [], ring: own, hole: ['holes'] }
        }
        return {
            group: own,
            ring: [],
            hole: own.includes('holes') ? [] : ['holes']
        }
    }

    /**
     * Lists the categories of something that belongs to a part, whatever it is.
     * @param {object} component Part.
     * @returns {string[]} One category, or none for a part without a side.
     */
    static ofComponent(component) {
        return PcbObjectCategories.#ofSide(
            CircuitJsonPcbPrimitiveFields.side(component?.layer)
        )
    }

    /**
     * Tells whether a primitive belongs to a hidden category.
     * @param {object} primitive Prepared PCB primitive.
     * @param {Set<string>} hiddenCategories Hidden categories.
     * @returns {boolean}
     */
    static isHidden(primitive, hiddenCategories) {
        return (
            hiddenCategories.size > 0 &&
            PcbObjectCategories.of(primitive).some((category) =>
                hiddenCategories.has(category)
            )
        )
    }

    /**
     * Lists the categories that a primitive has through its part. The side of
     * the part counts. The primitive itself can lie on the other one, as a text
     * on the back of a part does, or reach through the board.
     * @param {object} primitive Primitive.
     * @returns {string[]} One category, or none.
     */
    static #ofPart(primitive) {
        const { component, componentSide, componentKey, componentId, side } =
            primitive
        if (componentSide) return PcbObjectCategories.#ofSide(componentSide)
        if (!componentKey && !componentId) return []

        return PcbObjectCategories.#ofSide(
            CircuitJsonPcbPrimitiveFields.side(component?.layer) || side
        )
    }

    /**
     * Lists the category for the parts on one side of the board.
     * @param {unknown} side Side.
     * @returns {string[]} One category, or none without a side.
     */
    static #ofSide(side) {
        return side === 'top' || side === 'bottom' ? ['components-' + side] : []
    }

    /**
     * Resolves the category of copper and holes. Copper can be stated as an
     * area, although it is a pad of an unusual shape or a piece of a track. The
     * field `source_type` of such a row names what it is. A line that names an
     * area is the edge of this area.
     * @param {object} primitive Primitive of a copper kind.
     * @returns {string}
     */
    static #copper(primitive) {
        const { kind, source } = primitive
        if (kind === 'via') return PcbObjectCategories.#drilled(primitive)
        if (kind === 'track' && source?.pcb_copper_pour_id) return 'zones'

        const stated = source?.source_type
        return KINDS.get(COPPER_KINDS.has(stated) ? stated : kind)
    }

    /**
     * Resolves the category of a drilled primitive. Holes of parts and of the
     * board are pads as long as there is copper around them.
     * @param {object} primitive Drilled primitive.
     * @returns {'holes' | 'pads' | 'vias'}
     */
    static #drilled(primitive) {
        const type = primitive.source?.type
        if (type !== 'pcb_plated_hole' && type !== 'pcb_hole') return 'vias'

        const hasCopper = [
            [primitive.width, primitive.holeWidth],
            [primitive.height, primitive.holeHeight]
        ].some(([outer, hole]) => Number(outer) - Number(hole) > SMALLEST_RING)
        return hasCopper ? 'pads' : 'holes'
    }

    /**
     * Resolves the category of a primitive on a layer without copper. Notes can
     * lie on any layer, which only the name of their source tells.
     * @param {object} primitive Primitive.
     * @returns {string}
     */
    static #layer(primitive) {
        const { kind, source } = primitive
        if (DOCUMENTATION_KINDS.has(kind)) {
            const name = String(source?.source_layer ?? '')
            const stated = SOURCE_LAYERS.find(([names]) => names.test(name))
            if (stated) return stated[1]
        }
        return KINDS.get(kind) || String(kind ?? '')
    }
}

Object.freeze(PcbObjectCategories.prototype)
Object.freeze(PcbObjectCategories)
