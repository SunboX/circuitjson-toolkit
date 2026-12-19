import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { CircuitJsonSchematicSvgPortMetadata } from './CircuitJsonSchematicSvgPortMetadata.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'
import { SchematicPortLabelLayout } from './SchematicPortLabelLayout.mjs'
import { SchematicTextAnchor } from './SchematicTextAnchor.mjs'

/**
 * Renders schematic port terminals, their labels, and the pins of generated
 * component boxes.
 */
export class CircuitJsonSchematicPortSvgRenderer {
    /**
     * Renders all schematic ports.
     * @param {object[]} ports Schematic port rows.
     * @param {{ scale: Record<string, any>, sourcePorts: Map<string, object>, portHintCache: WeakMap<object, string>, bodies: { resolve: (port: object, sourcePort: object | null) => object | null } }} context Drawing context.
     * @returns {string} SVG group or an empty string.
     */
    static render(ports, context) {
        const markup = ports
            .map((port) =>
                CircuitJsonSchematicPortSvgRenderer.#port(port, context)
            )
            .filter(Boolean)
        return markup.length
            ? SchematicDrawingPaint.openGroup(
                  'schematic-ports',
                  context.scale,
                  {
                      fill: SchematicDrawingPaint.defaults.text,
                      'stroke-width': context.scale.strokeWidth
                  }
              ) +
                  markup.join('') +
                  '</g>'
            : ''
    }

    /**
     * Renders one schematic port.
     * @param {object} port Schematic port row.
     * @param {{ scale: Record<string, any>, sourcePorts: Map<string, object>, portHintCache: WeakMap<object, string>, bodies: { resolve: (port: object, sourcePort: object | null) => object | null } }} context Drawing context.
     * @returns {string} SVG group or an empty string.
     */
    static #port(port, context) {
        const center = CircuitJsonUnits.optionalPoint(port?.center || port)
        if (!center) return ''
        const sourcePort =
            context.sourcePorts.get(String(port.source_port_id || '').trim()) ||
            null
        const { scale } = context
        const resolveLabel = scale.canonical
            ? CircuitJsonSchematicSvgPortMetadata.displayLabel
            : CircuitJsonSchematicSvgPortMetadata.label
        const label = resolveLabel(port, sourcePort, context.portHintCache)
        const body = context.bodies.resolve(port, sourcePort)
        const layout = SchematicPortLabelLayout.resolve(port, center, {
            scale,
            isNumber: CircuitJsonSchematicSvgPortMetadata.isPinNumber(
                label,
                port,
                sourcePort
            ),
            body
        })
        return (
            '<g ' +
            CircuitJsonSchematicSvgPortMetadata.attributes(port, sourcePort) +
            '>' +
            (body?.isGenerated && layout.edge
                ? CircuitJsonSchematicPortSvgRenderer.#pin(center, layout.edge)
                : '') +
            '<circle class="schematic-port__terminal" cx="' +
            CircuitJsonSchematicPortSvgRenderer.#number(center.x) +
            '" cy="' +
            CircuitJsonSchematicPortSvgRenderer.#number(center.y) +
            '" r="' +
            CircuitJsonSchematicPortSvgRenderer.#number(scale.terminalRadius) +
            '"' +
            (scale.canonical
                ? SchematicDrawingPaint.attributes({
                      fill: SchematicDrawingPaint.defaults.ink
                  })
                : '') +
            '></circle>' +
            (label || !scale.canonical
                ? CircuitJsonSchematicPortSvgRenderer.#label(
                      label,
                      layout,
                      scale
                  )
                : '') +
            '</g>'
        )
    }

    /**
     * Renders the pin between a port and its generated component box.
     * @param {{ x: number, y: number }} center Port position.
     * @param {{ x: number, y: number }} edge Pin end at the box.
     * @returns {string} SVG line.
     */
    static #pin(center, edge) {
        return (
            '<line class="schematic-port__pin" x1="' +
            CircuitJsonSchematicPortSvgRenderer.#number(center.x) +
            '" y1="' +
            CircuitJsonSchematicPortSvgRenderer.#number(center.y) +
            '" x2="' +
            CircuitJsonSchematicPortSvgRenderer.#number(edge.x) +
            '" y2="' +
            CircuitJsonSchematicPortSvgRenderer.#number(edge.y) +
            '"' +
            SchematicDrawingPaint.attributes({
                stroke: SchematicDrawingPaint.defaults.ink
            }) +
            '></line>'
        )
    }

    /**
     * Renders one placed port label.
     * @param {string} label Label text.
     * @param {{ point: { x: number, y: number }, anchor: string, rotation: number }} layout Label placement.
     * @param {{ canonical: boolean }} scale Drawing scale.
     * @returns {string} SVG text.
     */
    static #label(label, layout, scale) {
        const x = CircuitJsonSchematicPortSvgRenderer.#number(layout.point.x)
        const y = CircuitJsonSchematicPortSvgRenderer.#number(layout.point.y)
        const alignment = SchematicTextAnchor.resolve(layout.anchor)
        return (
            '<text class="schematic-port__label" x="' +
            x +
            '" y="' +
            y +
            '"' +
            (scale.canonical && alignment.textAnchor !== 'start'
                ? ' text-anchor="' + alignment.textAnchor + '"'
                : '') +
            ' dominant-baseline="' +
            alignment.baseline +
            '"' +
            (layout.rotation
                ? ' transform="rotate(' +
                  layout.rotation +
                  ' ' +
                  x +
                  ' ' +
                  y +
                  ')"'
                : '') +
            '>' +
            SafeXmlText.escape(label) +
            '</text>'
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

Object.freeze(CircuitJsonSchematicPortSvgRenderer.prototype)
Object.freeze(CircuitJsonSchematicPortSvgRenderer)
