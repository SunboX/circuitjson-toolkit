import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { CircuitJsonSchematicSvgArcPath } from './CircuitJsonSchematicSvgArcPath.mjs'
import { CircuitJsonSchematicSvgPortMetadata } from './CircuitJsonSchematicSvgPortMetadata.mjs'
import { SchematicAnnotationLayout } from './SchematicAnnotationLayout.mjs'
import { SchematicComponentPresentation } from './SchematicComponentPresentation.mjs'
import { SchematicDrawingScale } from './SchematicDrawingScale.mjs'
import { SchematicPortLabelLayout } from './SchematicPortLabelLayout.mjs'
import { SchematicTableGeometry } from './SchematicTableGeometry.mjs'
import { SchematicTextBounds } from './SchematicTextBounds.mjs'

/**
 * Derives finite schematic canvas bounds from selected CircuitJSON geometry.
 */
export class SchematicGeometryBounds {
    /**
     * Preserves the direct legacy renderer's explicit-or-fixed canvas contract.
     * @param {{ elementsByType: Map<string, object[]> }} index Legacy element index.
     * @returns {{ minX: number, minY: number, maxX: number, maxY: number, width: number, height: number }} Legacy bounds.
     */
    static legacy(index) {
        const sheet = (index.elementsByType.get('schematic_sheet') || [])[0]
        const width = CircuitJsonUnits.optionalLength(sheet?.width)
        const height = CircuitJsonUnits.optionalLength(sheet?.height)
        return width !== null && height !== null
            ? { minX: 0, minY: 0, maxX: width, maxY: height, width, height }
            : {
                  minX: -10,
                  minY: -10,
                  maxX: 10,
                  maxY: 10,
                  width: 20,
                  height: 20
              }
    }

    /**
     * Resolves explicit sheet dimensions or selected content extents.
     * @param {{ elements?: object[], elementsByType: Map<string, object[]> }} index Selected schematic index.
     * @param {{ sourcePorts?: Map<string, object>, portHintCache?: WeakMap<object, string>, scale?: Record<string, any>, presentation?: SchematicComponentPresentation }} [shared] Values the drawing already resolved.
     * @returns {{ minX: number, minY: number, maxX: number, maxY: number, width: number, height: number }} Bounds.
     */
    static resolve(index, shared = {}) {
        const sheet = (index.elementsByType.get('schematic_sheet') || [])[0]
        const width = CircuitJsonUnits.optionalLength(sheet?.width)
        const height = CircuitJsonUnits.optionalLength(sheet?.height)
        if (width !== null && height !== null) {
            return {
                minX: 0,
                minY: 0,
                maxX: width,
                maxY: height,
                width,
                height
            }
        }

        const bounds = {
            minX: Infinity,
            minY: Infinity,
            maxX: -Infinity,
            maxY: -Infinity
        }
        const sourcePorts =
            shared.sourcePorts ||
            CircuitJsonSchematicSvgPortMetadata.sourcePorts(
                index.elementsByType.get('source_port') || []
            )
        const presentation =
            shared.presentation || new SchematicComponentPresentation(index)
        const sourceNames = new Map(
            (index.elementsByType.get('source_component') || []).map(
                (element) => [
                    String(element.source_component_id || '').trim(),
                    String(element.name || element.source_component_id || '')
                ]
            )
        )
        const drawing = {
            sourcePorts,
            portHintCache: shared.portHintCache || null,
            scale:
                shared.scale ||
                SchematicDrawingScale.resolve(index, sourcePorts),
            presentation,
            generatedLabels: SchematicGeometryBounds.#generatedLabels(
                index,
                sourceNames,
                presentation
            ),
            tables: SchematicTableGeometry.models(index)
        }
        for (const element of index.elements || []) {
            if (!String(element.type || '').startsWith('schematic_')) continue
            SchematicGeometryBounds.#includeElement(bounds, element, drawing)
        }
        if (!Number.isFinite(bounds.minX)) {
            return {
                minX: -10,
                minY: -10,
                maxX: 10,
                maxY: 10,
                width: 20,
                height: 20
            }
        }
        return SchematicGeometryBounds.#minimumExtent(bounds)
    }

    /**
     * Adds every standard geometry field from one schematic element.
     * @param {Record<string, number>} bounds Mutable bounds.
     * @param {object} element CircuitJSON element.
     * @param {Record<string, any>} drawing Shared drawing lookups.
     * @returns {void}
     */
    static #includeElement(bounds, element, drawing) {
        const { tables } = drawing
        const geometry = {
            minX: Infinity,
            minY: Infinity,
            maxX: -Infinity,
            maxY: -Infinity
        }
        const table = tables.get(
            String(element.schematic_table_id || '').trim()
        )
        if (element.type === 'schematic_table') {
            const rect = table || SchematicTableGeometry.tableRect(element)
            if (rect) {
                SchematicGeometryBounds.#include(geometry, {
                    x: rect.x,
                    y: rect.y
                })
                SchematicGeometryBounds.#include(geometry, {
                    x: rect.x + rect.width,
                    y: rect.y + rect.height
                })
            }
        } else if (element.type === 'schematic_table_cell') {
            const rect = SchematicTableGeometry.cellRect(element, table)
            if (rect) {
                SchematicGeometryBounds.#include(geometry, {
                    x: rect.x,
                    y: rect.y
                })
                SchematicGeometryBounds.#include(geometry, {
                    x: rect.x + rect.width,
                    y: rect.y + rect.height
                })
            }
        }
        let center = SchematicGeometryBounds.#point(
            element.center ||
                element.position ||
                element.anchor_position ||
                element
        )
        if (!center && SchematicGeometryBounds.#isDiagnostic(element)) {
            center = { x: 0, y: 0 }
        }
        const size =
            CircuitJsonUnits.optionalSize(element.size || element) ||
            (element.type === 'schematic_component'
                ? { width: 4, height: 3 }
                : null)
        if (center && size && element.type === 'schematic_image') {
            SchematicGeometryBounds.#includeRotatedImage(
                geometry,
                center,
                size,
                element.rotation
            )
        } else if (center && size) {
            SchematicGeometryBounds.#include(geometry, {
                x: center.x - size.width / 2,
                y: center.y - size.height / 2
            })
            SchematicGeometryBounds.#include(geometry, {
                x: center.x + size.width / 2,
                y: center.y + size.height / 2
            })
        } else if (center) {
            SchematicGeometryBounds.#include(geometry, center)
        }

        const radius = CircuitJsonUnits.optionalLength(element.radius)
        if (center && radius !== null) {
            const visibleRadius = Math.max(0, radius)
            SchematicGeometryBounds.#include(geometry, {
                x: center.x - visibleRadius,
                y: center.y - visibleRadius
            })
            SchematicGeometryBounds.#include(geometry, {
                x: center.x + visibleRadius,
                y: center.y + visibleRadius
            })
        }
        const visibleRadius = SchematicGeometryBounds.#visibleRadius(
            element,
            drawing.scale
        )
        if (center && visibleRadius !== null) {
            SchematicGeometryBounds.#include(geometry, {
                x: center.x - visibleRadius,
                y: center.y - visibleRadius
            })
            SchematicGeometryBounds.#include(geometry, {
                x: center.x + visibleRadius,
                y: center.y + visibleRadius
            })
        }

        if (element.type === 'schematic_arc') {
            const arcBounds =
                CircuitJsonSchematicSvgArcPath.boundsFromThreePoints(
                    SchematicGeometryBounds.#point(element.start),
                    SchematicGeometryBounds.#point(element.mid),
                    SchematicGeometryBounds.#point(element.end)
                )
            if (arcBounds) {
                SchematicGeometryBounds.#include(geometry, {
                    x: arcBounds.minX,
                    y: arcBounds.minY
                })
                SchematicGeometryBounds.#include(geometry, {
                    x: arcBounds.maxX,
                    y: arcBounds.maxY
                })
            }
        }

        for (const field of ['start', 'mid', 'end', 'from', 'to']) {
            SchematicGeometryBounds.#include(
                geometry,
                SchematicGeometryBounds.#point(element[field])
            )
        }
        for (const field of ['points', 'path', 'junctions']) {
            for (const point of Array.isArray(element[field])
                ? element[field]
                : []) {
                SchematicGeometryBounds.#include(
                    geometry,
                    SchematicGeometryBounds.#point(point)
                )
            }
        }
        for (const edge of Array.isArray(element.edges) ? element.edges : []) {
            SchematicGeometryBounds.#include(
                geometry,
                SchematicGeometryBounds.#point(edge?.from)
            )
            SchematicGeometryBounds.#include(
                geometry,
                SchematicGeometryBounds.#point(edge?.to)
            )
        }
        for (const point of [
            { x: element.x1, y: element.y1 },
            { x: element.x2, y: element.y2 }
        ]) {
            SchematicGeometryBounds.#include(
                geometry,
                SchematicGeometryBounds.#point(point)
            )
        }
        if (Number.isFinite(geometry.minX)) {
            const margin = SchematicGeometryBounds.#strokeMargin(element, table)
            SchematicGeometryBounds.#include(bounds, {
                x: geometry.minX - margin,
                y: geometry.minY - margin
            })
            SchematicGeometryBounds.#include(bounds, {
                x: geometry.maxX + margin,
                y: geometry.maxY + margin
            })
        }
        SchematicGeometryBounds.#includeVisibleText(bounds, element, drawing)
    }

    /**
     * Includes the exact axis-aligned extents of a center-rotated image.
     * @param {Record<string, number>} bounds Mutable bounds.
     * @param {{ x: number, y: number }} center Image center.
     * @param {{ width: number, height: number }} size Image size.
     * @param {unknown} rotation Rotation in canonical degrees.
     * @returns {void}
     */
    static #includeRotatedImage(bounds, center, size, rotation) {
        const radians = (CircuitJsonUnits.angle(rotation, 0) * Math.PI) / 180
        const cosine = Math.abs(Math.cos(radians))
        const sine = Math.abs(Math.sin(radians))
        const halfWidth = (cosine * size.width + sine * size.height) / 2
        const halfHeight = (sine * size.width + cosine * size.height) / 2
        SchematicGeometryBounds.#include(bounds, {
            x: center.x - halfWidth,
            y: center.y - halfHeight
        })
        SchematicGeometryBounds.#include(bounds, {
            x: center.x + halfWidth,
            y: center.y + halfHeight
        })
    }

    /**
     * Returns the visible radius for one schematic marker.
     * @param {object} element CircuitJSON element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {number | null} Marker radius.
     */
    static #visibleRadius(element, scale) {
        if (element.type === 'schematic_port') return scale.terminalRadius
        if (element.type === 'schematic_voltage_probe') return scale.probeRadius
        if (
            element.type === 'schematic_debug_object' &&
            element.shape === 'point'
        ) {
            return scale.debugPointRadius
        }
        return SchematicGeometryBounds.#isDiagnostic(element)
            ? scale.diagnosticRadius
            : null
    }

    /**
     * Resolves half of the effective explicit SVG stroke or table border.
     * @param {object} element CircuitJSON element.
     * @param {object | undefined} table Related table model.
     * @returns {number} Nonnegative stroke margin.
     */
    static #strokeMargin(element, table) {
        const width =
            element.type === 'schematic_table' ||
            element.type === 'schematic_table_cell'
                ? table?.borderWidth
                : CircuitJsonUnits.optionalLength(
                      element.stroke_width ?? element.strokeWidth
                  )
        return Math.max(0, Number(width) || 0) / 2
    }

    /**
     * Returns whether an element is rendered as a diagnostic marker.
     * @param {object} element CircuitJSON element.
     * @returns {boolean} Whether the element is a schematic diagnostic.
     */
    static #isDiagnostic(element) {
        const type = String(element.type || '')
        return type.startsWith('schematic_') && /(?:error|warning)/iu.test(type)
    }

    /**
     * Includes visible standard text, port, probe, and debug labels.
     * @param {Record<string, number>} bounds Mutable bounds.
     * @param {object} element CircuitJSON element.
     * @param {Record<string, any>} drawing Shared drawing lookups.
     * @returns {void}
     */
    static #includeVisibleText(bounds, element, drawing) {
        const { sourcePorts, generatedLabels, tables, scale } = drawing
        const type = String(element.type || '')
        let point = null
        let text = ''
        const fontSize =
            CircuitJsonUnits.optionalLength(element.font_size) ??
            scale.labelSize
        let anchor = element.anchor || element.anchor_side || ''
        let rotation = CircuitJsonUnits.angle(
            element.ccw_rotation ?? element.rotation,
            0
        )
        if (type === 'schematic_text' || type === 'schematic_net_label') {
            point = SchematicGeometryBounds.#point(
                element.anchor_position || element.position || element.center
            )
            text = String(element.text || element.name || '')
        } else if (
            type === 'schematic_component' ||
            type === 'schematic_symbol'
        ) {
            point = SchematicGeometryBounds.#point(element.center || element)
            text = generatedLabels.get(element) || ''
            anchor = 'center'
            rotation = 0
        } else if (type === 'schematic_group') {
            const center = SchematicGeometryBounds.#point(
                element.center || element
            )
            if (center) {
                ;({ point, anchor, text } = SchematicAnnotationLayout.group(
                    element,
                    center,
                    scale
                ))
            }
            rotation = 0
        } else if (type === 'schematic_table_cell') {
            const table = tables.get(
                String(element.schematic_table_id || '').trim()
            )
            const rect = SchematicTableGeometry.cellRect(element, table)
            if (rect) {
                const position = SchematicTableGeometry.textPosition(
                    element,
                    table,
                    rect
                )
                point = { x: position.x, y: position.y }
                anchor = position.namedAnchor
            }
            text = String(element.text || '')
            rotation = 0
        } else if (type === 'schematic_port') {
            const center = SchematicGeometryBounds.#point(element.center)
            const source =
                sourcePorts.get(String(element.source_port_id || '')) || null
            text = CircuitJsonSchematicSvgPortMetadata.displayLabel(
                element,
                source,
                drawing.portHintCache
            )
            if (center) {
                const layout = SchematicPortLabelLayout.resolve(
                    element,
                    center,
                    {
                        scale,
                        isNumber:
                            CircuitJsonSchematicSvgPortMetadata.isPinNumber(
                                text,
                                element,
                                source
                            ),
                        body: drawing.presentation.resolve(element, source)
                    }
                )
                point = layout.point
                anchor = layout.anchor
                rotation = layout.rotation
            }
        } else if (type === 'schematic_voltage_probe') {
            const center = SchematicGeometryBounds.#point(
                element.position || element.center
            )
            if (center) {
                ;({ point, anchor } = SchematicAnnotationLayout.probe(
                    center,
                    scale
                ))
            }
            text = String(element.name || element.label || '')
            rotation = 0
        } else if (type === 'schematic_debug_object') {
            const layout = SchematicAnnotationLayout.debug(element, scale)
            if (layout) ({ point, anchor } = layout)
            text = String(element.label ?? element.message ?? '')
            rotation = 0
        }
        if (!point || !text) return
        const textBounds = SchematicTextBounds.resolve(point, text, {
            fontSize,
            anchor,
            rotation
        })
        SchematicGeometryBounds.#include(bounds, {
            x: textBounds.minX,
            y: textBounds.minY
        })
        SchematicGeometryBounds.#include(bounds, {
            x: textBounds.maxX,
            y: textBounds.maxY
        })
    }

    /**
     * Reproduces generated component and symbol labels in renderer order.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Map<string, string>} sourceNames Source-component names.
     * @param {SchematicComponentPresentation} presentation Component presentation.
     * @returns {WeakMap<object, string>} Element-label lookup.
     */
    static #generatedLabels(index, sourceNames, presentation) {
        const labels = new WeakMap()
        for (const [type, prefix] of [
            ['schematic_component', 'U'],
            ['schematic_symbol', 'SYM']
        ]) {
            const elements = index.elementsByType.get(type) || []
            for (
                let elementIndex = 0;
                elementIndex < elements.length;
                elementIndex += 1
            ) {
                const element = elements[elementIndex]
                if (
                    type === 'schematic_component'
                        ? !presentation.needsLabel(element)
                        : element.show_label === false
                ) {
                    continue
                }
                labels.set(
                    element,
                    sourceNames.get(
                        String(element.source_component_id || '')
                    ) || String(element.name || prefix + (elementIndex + 1))
                )
            }
        }
        return labels
    }

    /**
     * Resolves one optional finite point.
     * @param {unknown} value Point candidate.
     * @returns {{ x: number, y: number } | null} Point.
     */
    static #point(value) {
        return CircuitJsonUnits.optionalPoint(value)
    }

    /**
     * Extends mutable bounds with one optional point.
     * @param {Record<string, number>} bounds Mutable bounds.
     * @param {{ x: number, y: number } | null} point Point.
     * @returns {void}
     */
    static #include(bounds, point) {
        if (!point) return
        bounds.minX = Math.min(bounds.minX, point.x)
        bounds.minY = Math.min(bounds.minY, point.y)
        bounds.maxX = Math.max(bounds.maxX, point.x)
        bounds.maxY = Math.max(bounds.maxY, point.y)
    }

    /**
     * Gives point-only and label-bearing geometry a stable visible canvas.
     * @param {{ minX: number, minY: number, maxX: number, maxY: number }} bounds Recovered bounds.
     * @returns {{ minX: number, minY: number, maxX: number, maxY: number, width: number, height: number }} Expanded bounds.
     */
    static #minimumExtent(bounds) {
        const centerX = (bounds.minX + bounds.maxX) / 2
        const centerY = (bounds.minY + bounds.maxY) / 2
        const width = Math.max(bounds.maxX - bounds.minX, 4)
        const height = Math.max(bounds.maxY - bounds.minY, 4)
        return {
            minX: centerX - width / 2,
            minY: centerY - height / 2,
            maxX: centerX + width / 2,
            maxY: centerY + height / 2,
            width,
            height
        }
    }
}
