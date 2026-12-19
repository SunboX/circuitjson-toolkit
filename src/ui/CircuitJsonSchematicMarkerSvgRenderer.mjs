import { CircuitJsonIndexer } from '../core/CircuitJsonIndexer.mjs'
import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicAnnotationLayout } from './SchematicAnnotationLayout.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'
import { SchematicTextAnchor } from './SchematicTextAnchor.mjs'

/**
 * Renders schematic voltage probes and diagnostic markers.
 */
export class CircuitJsonSchematicMarkerSvgRenderer {
    /**
     * Renders voltage probes.
     * @param {object[]} probes Probe rows.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static renderProbes(probes, scale) {
        const markup = probes
            .map((probe) =>
                CircuitJsonSchematicMarkerSvgRenderer.#probe(probe, scale)
            )
            .filter(Boolean)
        return CircuitJsonSchematicMarkerSvgRenderer.#group(
            'schematic-probes',
            markup,
            scale
        )
    }

    /**
     * Renders warning and error markers.
     * @param {object[]} elements All selected elements.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static renderDiagnostics(elements, scale) {
        const markup = elements
            .filter((element) => {
                const type = String(element?.type || '')
                return (
                    type.startsWith('schematic_') &&
                    /(?:error|warning)/iu.test(type)
                )
            })
            .map((element) =>
                CircuitJsonSchematicMarkerSvgRenderer.#diagnostic(
                    element,
                    scale
                )
            )
        return CircuitJsonSchematicMarkerSvgRenderer.#group(
            'schematic-diagnostics',
            markup,
            scale
        )
    }

    /**
     * Wraps marker markup in its painted group.
     * @param {string} className Group class.
     * @param {string[]} markup Marker markup.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static #group(className, markup, scale) {
        return markup.length
            ? SchematicDrawingPaint.openGroup(className, scale, {
                  fill: SchematicDrawingPaint.defaults.alert
              }) +
                  markup.join('') +
                  '</g>'
            : ''
    }

    /**
     * Renders one voltage probe.
     * @param {object} probe Probe row.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static #probe(probe, scale) {
        const center =
            CircuitJsonUnits.optionalPoint(probe.position) ||
            CircuitJsonUnits.optionalPoint(probe?.center || probe)
        if (!center) return ''
        const label = String(probe.name || probe.label || '').trim()
        const layout = SchematicAnnotationLayout.probe(center, scale)
        return (
            '<g class="schematic-probe" data-schematic-probe-id="' +
            SafeXmlText.escape(CircuitJsonIndexer.getElementId(probe)) +
            '">' +
            CircuitJsonSchematicMarkerSvgRenderer.#circle(
                center,
                scale.probeRadius
            ) +
            '<text x="' +
            CircuitJsonSchematicMarkerSvgRenderer.#number(layout.point.x) +
            '" y="' +
            CircuitJsonSchematicMarkerSvgRenderer.#number(layout.point.y) +
            '" dominant-baseline="' +
            SchematicTextAnchor.resolve(layout.anchor).baseline +
            '">' +
            SafeXmlText.escape(label) +
            '</text></g>'
        )
    }

    /**
     * Renders one diagnostic marker.
     * @param {object} element Diagnostic row.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group.
     */
    static #diagnostic(element, scale) {
        const center = CircuitJsonUnits.optionalPoint(
            element?.center || element
        ) || { x: 0, y: 0 }
        return (
            '<g class="schematic-diagnostic-marker schematic-diagnostic-marker--' +
            (element.warning_type ? 'warning' : 'error') +
            '" data-schematic-diagnostic-id="' +
            SafeXmlText.escape(CircuitJsonIndexer.getElementId(element)) +
            '"><title>' +
            SafeXmlText.escape(
                element.message ||
                    element.error_type ||
                    element.warning_type ||
                    ''
            ) +
            '</title>' +
            CircuitJsonSchematicMarkerSvgRenderer.#circle(
                center,
                scale.diagnosticRadius
            ) +
            '</g>'
        )
    }

    /**
     * Renders one marker circle.
     * @param {{ x: number, y: number }} center Circle center.
     * @param {number} radius Circle radius.
     * @returns {string} SVG circle.
     */
    static #circle(center, radius) {
        return (
            '<circle cx="' +
            CircuitJsonSchematicMarkerSvgRenderer.#number(center.x) +
            '" cy="' +
            CircuitJsonSchematicMarkerSvgRenderer.#number(center.y) +
            '" r="' +
            CircuitJsonSchematicMarkerSvgRenderer.#number(radius) +
            '"></circle>'
        )
    }

    /**
     * Formats one finite SVG number.
     * @param {number} value Number candidate.
     * @returns {string} SVG number.
     */
    static #number(value) {
        return Number.isFinite(value)
            ? Number(value.toFixed(6)).toString()
            : '0'
    }
}

Object.freeze(CircuitJsonSchematicMarkerSvgRenderer.prototype)
Object.freeze(CircuitJsonSchematicMarkerSvgRenderer)
