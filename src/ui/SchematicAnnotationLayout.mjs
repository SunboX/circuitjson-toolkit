import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'

/**
 * Places the names of groups, voltage probes, and debug objects beside what
 * they annotate. The drawing and its bounds share this one layout.
 */
export class SchematicAnnotationLayout {
    /**
     * Resolves the name of one schematic group. A group drawn as a box carries
     * its name in the middle. The outline of any other group surrounds further
     * elements, so the name sits on its corner.
     * @param {object} group Schematic group row.
     * @param {{ x: number, y: number }} center Group center.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {{ text: string, point: { x: number, y: number }, anchor: string }} Name and placement.
     */
    static group(group, center, scale) {
        const name = String(group.name || '')
        if (!scale.canonical) {
            return {
                text: name || String(group.schematic_group_id || ''),
                point: center,
                anchor: 'center'
            }
        }
        const size =
            CircuitJsonUnits.optionalSize(group.size) ||
            CircuitJsonUnits.optionalSize(group)
        if (group.show_as_schematic_box === true || !size) {
            return { text: name, point: center, anchor: 'center' }
        }
        return {
            text: name,
            ...SchematicAnnotationLayout.#corner(center, size, scale)
        }
    }

    /**
     * Resolves the placement of one voltage probe name. It stays clear of the
     * trace that runs through the probe.
     * @param {{ x: number, y: number }} center Probe position.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {{ point: { x: number, y: number }, anchor: string }} Name placement.
     */
    static probe(center, scale) {
        return scale.canonical
            ? {
                  point: {
                      x: center.x + scale.probeRadius,
                      y: center.y - scale.probeRadius / 2
                  },
                  anchor: 'bottom_left'
              }
            : {
                  point: { x: center.x + scale.probeGap, y: center.y },
                  anchor: 'center_left'
              }
    }

    /**
     * Resolves the placement of one debug label. An outline carries it on its
     * corner, a point or a line beside itself like a probe.
     * @param {Record<string, any>} element Debug row.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {{ point: { x: number, y: number }, anchor: string } | null} Label placement or null without a position.
     */
    static debug(element, scale) {
        const start = CircuitJsonUnits.optionalPoint(element.start)
        const end = CircuitJsonUnits.optionalPoint(element.end)
        const point =
            (element.shape !== 'line' &&
                CircuitJsonUnits.optionalPoint(element.center)) ||
            (start &&
                end && { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 })
        if (!point) return null
        if (!scale.canonical) return { point, anchor: 'center' }
        const size = ['line', 'point'].includes(element.shape)
            ? null
            : CircuitJsonUnits.optionalSize(element.size || element)
        return size
            ? SchematicAnnotationLayout.#corner(point, size, scale)
            : SchematicAnnotationLayout.probe(point, scale)
    }

    /**
     * Places a name on the corner of an outline.
     * @param {{ x: number, y: number }} center Outline center.
     * @param {{ width: number, height: number }} size Outline size.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {{ point: { x: number, y: number }, anchor: string }} Name placement.
     */
    static #corner(center, size, scale) {
        return {
            point: {
                x: center.x - size.width / 2,
                y: center.y - size.height / 2 - scale.terminalGap / 2
            },
            anchor: 'bottom_left'
        }
    }
}

Object.freeze(SchematicAnnotationLayout.prototype)
Object.freeze(SchematicAnnotationLayout)
