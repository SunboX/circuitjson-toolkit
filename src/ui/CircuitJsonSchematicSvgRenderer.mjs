import { CircuitJsonIndexer } from '../core/CircuitJsonIndexer.mjs'
import { CircuitJsonRowConventions } from '../core/CircuitJsonRowConventions.mjs'
import { CircuitJsonUnits } from '../core/CircuitJsonUnits.mjs'
import { CircuitJsonLegacyNormalizer } from '../core/context/CircuitJsonLegacyNormalizer.mjs'
import { CircuitJsonSchematicSvgArcPath } from './CircuitJsonSchematicSvgArcPath.mjs'
import { CircuitJsonSchematicDebugRenderer } from './CircuitJsonSchematicDebugRenderer.mjs'
import { CircuitJsonSchematicDisplayModel } from './CircuitJsonSchematicDisplayModel.mjs'
import { CircuitJsonSchematicLineRenderer } from './CircuitJsonSchematicLineRenderer.mjs'
import { CircuitJsonSchematicImageSvgRenderer } from './CircuitJsonSchematicImageSvgRenderer.mjs'
import { CircuitJsonSchematicMarkerSvgRenderer } from './CircuitJsonSchematicMarkerSvgRenderer.mjs'
import { CircuitJsonSchematicPortSvgRenderer } from './CircuitJsonSchematicPortSvgRenderer.mjs'
import { CircuitJsonSchematicSheetSymbolSvgRenderer } from './CircuitJsonSchematicSheetSymbolSvgRenderer.mjs'
import { CircuitJsonSchematicSvgPortMetadata } from './CircuitJsonSchematicSvgPortMetadata.mjs'
import { CircuitJsonSchematicSvgPrimitiveAttributes } from './CircuitJsonSchematicSvgPrimitiveAttributes.mjs'
import { CircuitJsonSchematicTableSvgRenderer } from './CircuitJsonSchematicTableSvgRenderer.mjs'
import { CircuitJsonSchematicTextSvgRenderer } from './CircuitJsonSchematicTextSvgRenderer.mjs'
import { SchematicAnnotationLayout } from './SchematicAnnotationLayout.mjs'
import { SchematicComponentPresentation } from './SchematicComponentPresentation.mjs'
import { SchematicDrawingPaint } from './SchematicDrawingPaint.mjs'
import { SchematicDrawingScale } from './SchematicDrawingScale.mjs'
import { SchematicGeometryBounds } from './SchematicGeometryBounds.mjs'
import { SafeXmlText } from './SafeXmlText.mjs'
import { SchematicTextAnchor } from './SchematicTextAnchor.mjs'

/**
 * Renders standards-shaped schematic element arrays into app-compatible SVG.
 */
export class CircuitJsonSchematicSvgRenderer {
    /**
     * Renders one schematic document into SVG markup.
     * @param {object | object[]} documentModel Parsed document model.
     * @param {{ assets?: object[], yAxis?: 'up' | 'down' }} [options] Render resources and the direction in which the rows count `y`. A selected index may lack the row that names their source.
     * @returns {string}
     */
    static render(documentModel, options = {}) {
        const prepared = documentModel?.elementsByType instanceof Map
        const yAxis =
            options.yAxis || CircuitJsonRowConventions.yAxis(documentModel)
        const rowIndex = prepared
            ? documentModel
            : CircuitJsonIndexer.index(
                  CircuitJsonLegacyNormalizer.normalize(
                      CircuitJsonSchematicSvgRenderer.#elements(documentModel),
                      { yAxis }
                  )
              )
        const ySum = CircuitJsonSchematicDisplayModel.ySum(rowIndex, yAxis)
        const index = CircuitJsonSchematicDisplayModel.index(rowIndex, ySum)
        const sourcePorts = CircuitJsonSchematicSvgPortMetadata.sourcePorts(
            CircuitJsonSchematicSvgRenderer.#all(index, 'source_port')
        )
        const portHintCache = new WeakMap()
        const scale = prepared
            ? SchematicDrawingScale.resolve(index, sourcePorts)
            : SchematicDrawingScale.legacy()
        const presentation = new SchematicComponentPresentation(index)
        const bounds = prepared
            ? SchematicGeometryBounds.resolve(index, {
                  sourcePorts,
                  portHintCache,
                  scale,
                  presentation
              })
            : SchematicGeometryBounds.legacy(index)
        const viewBox = CircuitJsonSchematicSvgRenderer.#viewBox(bounds)
        return (
            '<svg class="schematic-svg schematic-svg--circuitjson" xmlns="http://www.w3.org/2000/svg" role="img"' +
            (prepared
                ? SchematicDrawingPaint.attributes({
                      'font-size': scale.labelSize
                  })
                : '') +
            ' viewBox="' +
            CircuitJsonSchematicSvgRenderer.#formatViewBox(viewBox) +
            '"' +
            CircuitJsonSchematicDisplayModel.rootAttribute(ySum) +
            '>' +
            (prepared ? SchematicDrawingPaint.authoredPalette(index) : '') +
            CircuitJsonSchematicSvgRenderer.#renderSheet(bounds, scale) +
            CircuitJsonSchematicImageSvgRenderer.render(
                CircuitJsonSchematicSvgRenderer.#all(index, 'schematic_image'),
                options.assets || documentModel?.assets || []
            ) +
            CircuitJsonSchematicSvgRenderer.#renderComponents(
                index,
                scale,
                presentation
            ) +
            CircuitJsonSchematicSvgRenderer.#renderSymbols(index, scale) +
            CircuitJsonSchematicSvgRenderer.#renderGroups(index, scale) +
            CircuitJsonSchematicSheetSymbolSvgRenderer.render(
                CircuitJsonSchematicSvgRenderer.#all(
                    index,
                    'schematic_sheet_symbol'
                ),
                scale
            ) +
            CircuitJsonSchematicSvgRenderer.#renderGraphics(index, scale) +
            CircuitJsonSchematicPortSvgRenderer.render(
                CircuitJsonSchematicSvgRenderer.#all(index, 'schematic_port'),
                { scale, sourcePorts, portHintCache, bodies: presentation }
            ) +
            CircuitJsonSchematicSvgRenderer.#renderTables(index, scale) +
            CircuitJsonSchematicTextSvgRenderer.render(
                ['schematic_text', 'schematic_net_label'].flatMap((type) =>
                    CircuitJsonSchematicSvgRenderer.#all(index, type)
                ),
                scale
            ) +
            CircuitJsonSchematicMarkerSvgRenderer.renderProbes(
                CircuitJsonSchematicSvgRenderer.#all(
                    index,
                    'schematic_voltage_probe'
                ),
                scale
            ) +
            CircuitJsonSchematicSvgRenderer.#renderDebugObjects(index, scale) +
            CircuitJsonSchematicMarkerSvgRenderer.renderDiagnostics(
                index.elements || [],
                scale
            ) +
            '</svg>'
        )
    }

    /**
     * Returns schematic rows at the places where a drawing shows them. Hosts
     * that draw onto the picture get the same geometry as the picture.
     * @param {object[]} rows CircuitJSON rows.
     * @param {number | null} ySum Value of `data-schematic-y-sum` of the drawing, or `null` without it.
     * @returns {object[]} Rows in drawing coordinates.
     */
    static drawnRows(rows, ySum) {
        return CircuitJsonSchematicDisplayModel.rows(rows, ySum)
    }

    /**
     * Returns element rows from an array or wrapper object.
     * @param {object | object[]} documentModel Parsed document model.
     * @returns {object[]}
     */
    static #elements(documentModel) {
        if (Array.isArray(documentModel)) return documentModel
        if (Array.isArray(documentModel?.elements))
            return documentModel.elements
        if (Array.isArray(documentModel?.circuitJson)) {
            return documentModel.circuitJson
        }
        return []
    }

    /**
     * Renders the schematic sheet backdrop.
     * @param {object} bounds Sheet bounds.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderSheet(bounds, scale) {
        return (
            '<rect class="sheet-backdrop schematic-sheet" x="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(bounds.minX) +
            '" y="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(bounds.minY) +
            '" width="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(bounds.width) +
            '" height="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(bounds.height) +
            '"' +
            CircuitJsonSchematicSvgRenderer.#canonical(scale, {
                fill: SchematicDrawingPaint.defaults.sheet,
                stroke: SchematicDrawingPaint.defaults.sheetBorder,
                'stroke-width': scale.strokeWidth
            }) +
            '></rect>'
        )
    }

    /**
     * Renders schematic component boxes and their generated labels.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @param {SchematicComponentPresentation} presentation Component presentation.
     * @returns {string} Schematic component markup.
     */
    static #renderComponents(index, scale, presentation) {
        const sourceNames = CircuitJsonSchematicSvgRenderer.#sourceNames(index)
        const components = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_component'
        ).map((component, componentIndex) => {
            const center = CircuitJsonSchematicSvgRenderer.#center(
                component
            ) || {
                x: 0,
                y: 0
            }
            const size = CircuitJsonUnits.optionalSize(component.size) || {
                width: 4,
                height: 3
            }
            const key =
                sourceNames.get(String(component.source_component_id || '')) ||
                String(component.name || 'U' + (componentIndex + 1))
            const x = center.x - size.width / 2
            const y = center.y - size.height / 2
            const hasLabel = scale.canonical
                ? presentation.needsLabel(component)
                : component.show_label !== false
            const label = !hasLabel
                ? ''
                : '<text class="schematic-component__label" x="' +
                  CircuitJsonSchematicSvgRenderer.#formatNumber(center.x) +
                  '" y="' +
                  CircuitJsonSchematicSvgRenderer.#formatNumber(center.y) +
                  '" text-anchor="middle" dominant-baseline="central">' +
                  CircuitJsonSchematicSvgRenderer.#escapeHtml(key) +
                  '</text>'

            return (
                '<g class="schematic-component" data-component-key="' +
                CircuitJsonSchematicSvgRenderer.#escapeHtml(key) +
                '" data-schematic-component-id="' +
                CircuitJsonSchematicSvgRenderer.#escapeHtml(
                    component.schematic_component_id || ''
                ) +
                '">' +
                (!scale.canonical || presentation.needsBody(component)
                    ? '<rect class="schematic-component__body" fill="var(--schematic-fill-color, #f1d8bd)" stroke="var(--schematic-default-ink-color, #008aa3)" x="' +
                      CircuitJsonSchematicSvgRenderer.#formatNumber(x) +
                      '" y="' +
                      CircuitJsonSchematicSvgRenderer.#formatNumber(y) +
                      '" width="' +
                      CircuitJsonSchematicSvgRenderer.#formatNumber(
                          size.width
                      ) +
                      '" height="' +
                      CircuitJsonSchematicSvgRenderer.#formatNumber(
                          size.height
                      ) +
                      '"></rect>'
                    : '') +
                label +
                '</g>'
            )
        })

        return CircuitJsonSchematicSvgRenderer.#labeledGroup(
            'schematic-components',
            components,
            scale
        )
    }

    /**
     * Renders reusable schematic symbol rows.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderSymbols(index, scale) {
        const sourceNames = CircuitJsonSchematicSvgRenderer.#sourceNames(index)
        const symbols = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_symbol'
        )
            .map((symbol, symbolIndex) =>
                CircuitJsonSchematicSvgRenderer.#symbolElement(
                    symbol,
                    symbolIndex,
                    sourceNames
                )
            )
            .filter(Boolean)
        return CircuitJsonSchematicSvgRenderer.#labeledGroup(
            'schematic-symbols',
            symbols,
            scale
        )
    }

    /**
     * Renders one schematic symbol.
     * @param {object} symbol Symbol row.
     * @param {number} symbolIndex Symbol index.
     * @param {Map<string, string>} sourceNames Source display names.
     * @returns {string}
     */
    static #symbolElement(symbol, symbolIndex, sourceNames) {
        const center = CircuitJsonSchematicSvgRenderer.#center(symbol)
        const size = CircuitJsonSchematicSvgRenderer.#size(symbol)
        if (!center || !size) return ''
        const key =
            sourceNames.get(String(symbol.source_component_id || '')) ||
            String(symbol.name || 'SYM' + (symbolIndex + 1))
        const x = center.x - size.width / 2
        const y = center.y - size.height / 2

        return (
            '<g class="schematic-symbol" data-component-key="' +
            CircuitJsonSchematicSvgRenderer.#escapeHtml(key) +
            '" data-schematic-symbol-id="' +
            CircuitJsonSchematicSvgRenderer.#escapeHtml(
                symbol.schematic_symbol_id || ''
            ) +
            '"><rect class="schematic-symbol__body" fill="var(--schematic-fill-color, #f1d8bd)" stroke="var(--schematic-default-ink-color, #008aa3)" x="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(x) +
            '" y="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(y) +
            '" width="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(size.width) +
            '" height="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(size.height) +
            '"></rect><text class="schematic-symbol__label" x="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(center.x) +
            '" y="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(center.y) +
            '" text-anchor="middle" dominant-baseline="central">' +
            CircuitJsonSchematicSvgRenderer.#escapeHtml(key) +
            '</text></g>'
        )
    }

    /**
     * Renders schematic grouping bounds.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderGroups(index, scale) {
        const groups = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_group'
        )
            .map((element) =>
                CircuitJsonSchematicSvgRenderer.#groupElement(element, scale)
            )
            .filter(Boolean)
        return CircuitJsonSchematicSvgRenderer.#labeledGroup(
            'schematic-groups',
            groups,
            scale
        )
    }

    /**
     * Renders one schematic group.
     * @param {object} element Group element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #groupElement(element, scale) {
        const rect = CircuitJsonSchematicSvgRenderer.#rectAttributes(element)
        const center = CircuitJsonSchematicSvgRenderer.#center(element)
        if (!rect || !center) return ''
        const label = SchematicAnnotationLayout.group(element, center, scale)
        const alignment = SchematicTextAnchor.resolve(label.anchor)

        return (
            '<g class="schematic-group" data-schematic-group-id="' +
            CircuitJsonSchematicSvgRenderer.#escapeHtml(
                element.schematic_group_id || ''
            ) +
            '"><rect class="schematic-group__bounds" ' +
            rect +
            CircuitJsonSchematicSvgRenderer.#canonical(scale, {
                fill: 'none',
                stroke: SchematicDrawingPaint.defaults.note,
                'stroke-dasharray':
                    CircuitJsonSchematicSvgRenderer.#formatNumber(
                        scale.labelSize * 0.6
                    )
            }) +
            '></rect>' +
            (label.text || !scale.canonical
                ? '<text class="schematic-group__label" x="' +
                  CircuitJsonSchematicSvgRenderer.#formatNumber(label.point.x) +
                  '" y="' +
                  CircuitJsonSchematicSvgRenderer.#formatNumber(label.point.y) +
                  '" text-anchor="' +
                  alignment.textAnchor +
                  '" dominant-baseline="' +
                  alignment.baseline +
                  '">' +
                  CircuitJsonSchematicSvgRenderer.#escapeHtml(label.text) +
                  '</text>'
                : '') +
            '</g>'
        )
    }

    /**
     * Renders lines, traces, and shapes. Canonical drawings put the shapes
     * below, so a filled shape never hides the lines drawn on it.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderGraphics(index, scale) {
        const graphics = [
            CircuitJsonSchematicSvgRenderer.#renderLines(index, scale),
            CircuitJsonSchematicSvgRenderer.#renderShapes(index, scale)
        ]
        return (scale.canonical ? graphics.reverse() : graphics).join('')
    }

    /**
     * Renders schematic line and trace elements.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderLines(index, scale) {
        // Traces carry no paint of their own. Canonical drawings put them
        // below the lines, so a line on the same path keeps its authored color.
        const types = scale.canonical
            ? ['schematic_trace', 'schematic_line']
            : ['schematic_line', 'schematic_trace']
        const lines = types
            .flatMap((type) =>
                CircuitJsonSchematicSvgRenderer.#all(index, type)
            )
            .flatMap((element) =>
                CircuitJsonSchematicLineRenderer.render(element, scale)
            )
            .filter(Boolean)
        return CircuitJsonSchematicSvgRenderer.#strokedGroup(
            'schematic-wires',
            lines,
            scale
        )
    }

    /**
     * Renders schematic rectangle and circle shapes.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderShapes(index, scale) {
        const rects = ['schematic_rect', 'schematic_box']
            .flatMap((type) =>
                CircuitJsonSchematicSvgRenderer.#all(index, type)
            )
            .map((element) =>
                CircuitJsonSchematicSvgRenderer.#rectElement(element, scale)
            )
            .filter(Boolean)
        const circles = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_circle'
        )
            .map((element) =>
                CircuitJsonSchematicSvgRenderer.#circleElement(element, scale)
            )
            .filter(Boolean)
        const arcs = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_arc'
        )
            .map((element) =>
                CircuitJsonSchematicSvgRenderer.#arcElement(element, scale)
            )
            .filter(Boolean)
        const paths = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_path'
        )
            .map((element) =>
                CircuitJsonSchematicSvgRenderer.#pathElement(element, scale)
            )
            .filter(Boolean)
        const markup = [...rects, ...circles, ...arcs, ...paths]
        return CircuitJsonSchematicSvgRenderer.#strokedGroup(
            'schematic-shapes',
            markup,
            scale
        )
    }

    /**
     * Renders one schematic rectangle. Round corners reach at most to the middle
     * of the shorter side; SVG alone would limit both directions separately.
     * @param {object} element Rectangle element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #rectElement(element, scale) {
        const center = CircuitJsonSchematicSvgRenderer.#center(element)
        const size = CircuitJsonUnits.optionalSize(element.size || element)
        if (!center || !size) return ''
        const radius = Math.min(
            CircuitJsonUnits.optionalLength(element.corner_radius) || 0,
            size.width / 2,
            size.height / 2
        )
        return (
            '<rect class="schematic-shape schematic-shape--rect" x="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(
                center.x - size.width / 2
            ) +
            '" y="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(
                center.y - size.height / 2
            ) +
            '" width="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(size.width) +
            '" height="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(size.height) +
            (radius > 0
                ? '" rx="' +
                  CircuitJsonSchematicSvgRenderer.#formatNumber(radius)
                : '') +
            '"' +
            CircuitJsonSchematicSvgPrimitiveAttributes.attributes(element, {
                scale
            }) +
            '></rect>'
        )
    }

    /**
     * Renders one schematic circle.
     * @param {object} element Circle element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #circleElement(element, scale) {
        const center = CircuitJsonSchematicSvgRenderer.#center(element)
        const radius = CircuitJsonUnits.optionalLength(element.radius)
        if (!center || radius === null) return ''
        return (
            '<circle class="schematic-shape schematic-shape--circle" cx="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(center.x) +
            '" cy="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(center.y) +
            '" r="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(radius) +
            '"' +
            CircuitJsonSchematicSvgPrimitiveAttributes.attributes(element, {
                scale
            }) +
            '></circle>'
        )
    }

    /**
     * Renders one schematic arc.
     * @param {object} element Arc element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #arcElement(element, scale) {
        const threePointPath = CircuitJsonSchematicSvgArcPath.fromThreePoints(
            CircuitJsonSchematicSvgRenderer.#point(element.start),
            CircuitJsonSchematicSvgRenderer.#point(element.mid),
            CircuitJsonSchematicSvgRenderer.#point(element.end)
        )
        if (threePointPath) {
            return (
                '<path class="schematic-shape schematic-shape--arc" d="' +
                CircuitJsonSchematicSvgRenderer.#escapeHtml(threePointPath) +
                '"' +
                CircuitJsonSchematicSvgPrimitiveAttributes.attributes(element, {
                    fill: false,
                    scale
                }) +
                '></path>'
            )
        }

        const center = CircuitJsonSchematicSvgRenderer.#center(element)
        const radius = CircuitJsonUnits.optionalLength(element.radius)
        if (!center || radius === null) return ''
        const startAngle = CircuitJsonUnits.angle(
            element.start_angle_degrees ??
                element.start_angle ??
                element.startAngle,
            0
        )
        const endAngle = CircuitJsonUnits.angle(
            element.end_angle_degrees ?? element.end_angle ?? element.endAngle,
            360
        )
        const start = CircuitJsonSchematicSvgRenderer.#polarPoint(
            center,
            radius,
            startAngle
        )
        const end = CircuitJsonSchematicSvgRenderer.#polarPoint(
            center,
            radius,
            endAngle
        )
        const standardAngles =
            element.start_angle_degrees !== undefined ||
            element.end_angle_degrees !== undefined
        const sweep =
            element.direction === 'clockwise'
                ? 1
                : element.direction === 'counterclockwise' || standardAngles
                  ? 0
                  : 1
        const span = CircuitJsonSchematicSvgRenderer.#directedAngleSpan(
            startAngle,
            endAngle,
            sweep
        )
        const largeArc = span > 180 ? 1 : 0
        const midpoint = CircuitJsonSchematicSvgRenderer.#polarPoint(
            center,
            radius,
            startAngle + (sweep ? 180 : -180)
        )
        /**
         * Builds one SVG arc command for the resolved circle.
         * @param {{ x: number, y: number }} point Command endpoint.
         * @param {boolean} [fullTurn] Whether this is half of a full turn.
         * @returns {string} SVG path command.
         */
        const arcEnd = (point, fullTurn = false) =>
            ' A ' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(radius) +
            ' ' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(radius) +
            ' 0 ' +
            (fullTurn ? 0 : largeArc) +
            ' ' +
            sweep +
            ' ' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(point.x) +
            ' ' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(point.y)
        const path =
            span === 360
                ? arcEnd(midpoint, true) + arcEnd(start, true)
                : arcEnd(end)

        return (
            '<path class="schematic-shape schematic-shape--arc" d="M ' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(start.x) +
            ' ' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(start.y) +
            path +
            '"' +
            CircuitJsonSchematicSvgPrimitiveAttributes.attributes(element, {
                fill: false,
                scale
            }) +
            '></path>'
        )
    }

    /**
     * Renders one schematic polyline path.
     * @param {object} element Path element.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #pathElement(element, scale) {
        const points = CircuitJsonSchematicSvgRenderer.#points(element)
        if (points.length < 2) return ''
        const tag = element?.is_filled === true ? 'polygon' : 'polyline'
        return (
            '<' +
            tag +
            ' class="schematic-shape schematic-shape--path" points="' +
            CircuitJsonSchematicSvgRenderer.#escapeHtml(
                CircuitJsonSchematicSvgRenderer.#pointsAttribute(points)
            ) +
            '"' +
            CircuitJsonSchematicSvgPrimitiveAttributes.attributes(element, {
                fill: tag === 'polygon',
                scale
            }) +
            '></' +
            tag +
            '>'
        )
    }

    /**
     * Renders schematic tables and cells.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderTables(index, scale) {
        return CircuitJsonSchematicTableSvgRenderer.render(
            index,
            {
                escapeHtml: CircuitJsonSchematicSvgRenderer.#escapeHtml,
                formatNumber: CircuitJsonSchematicSvgRenderer.#formatNumber
            },
            scale
        )
    }

    /**
     * Renders schematic debug objects.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string}
     */
    static #renderDebugObjects(index, scale) {
        const objects = CircuitJsonSchematicSvgRenderer.#all(
            index,
            'schematic_debug_object'
        )
            .map((element) =>
                CircuitJsonSchematicDebugRenderer.render(element, scale)
            )
            .filter(Boolean)
        return CircuitJsonSchematicSvgRenderer.#labeledGroup(
            'schematic-debug-objects',
            objects,
            scale
        )
    }

    /**
     * Wraps shapes with labels. Text and line defaults apply to all children.
     * @param {string} className Group class.
     * @param {string[]} markup Child markup.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static #labeledGroup(className, markup, scale) {
        return markup.length
            ? SchematicDrawingPaint.openGroup(className, scale, {
                  fill: SchematicDrawingPaint.defaults.text,
                  'stroke-width': scale.strokeWidth
              }) +
                  markup.join('') +
                  '</g>'
            : ''
    }

    /**
     * Wraps outlines that may come without an authored stroke.
     * @param {string} className Group class.
     * @param {string[]} markup Child markup.
     * @param {Record<string, any>} scale Drawing scale.
     * @returns {string} SVG group or an empty string.
     */
    static #strokedGroup(className, markup, scale) {
        return markup.length
            ? SchematicDrawingPaint.openGroup(className, scale, {
                  stroke: SchematicDrawingPaint.defaults.ink,
                  'stroke-width': scale.strokeWidth
              }) +
                  markup.join('') +
                  '</g>'
            : ''
    }

    /**
     * Serializes attributes that only canonical drawings carry.
     * @param {Record<string, any>} scale Drawing scale.
     * @param {Record<string, string | number>} attributes Attribute values.
     * @returns {string} SVG attributes or an empty string.
     */
    static #canonical(scale, attributes) {
        return scale.canonical
            ? SchematicDrawingPaint.attributes(attributes)
            : ''
    }

    /**
     * Builds source component display names.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @returns {Map<string, string>}
     */
    static #sourceNames(index) {
        return new Map(
            CircuitJsonSchematicSvgRenderer.#all(index, 'source_component').map(
                (element) => [
                    String(element.source_component_id || '').trim(),
                    String(element.name || element.source_component_id || '')
                ]
            )
        )
    }

    /**
     * Builds a padded SVG viewBox.
     * @param {object} bounds Bounds.
     * @returns {object}
     */
    static #viewBox(bounds) {
        const padding = Math.max(bounds.width, bounds.height, 1) * 0.06
        return {
            minX: bounds.minX - padding,
            minY: bounds.minY - padding,
            width: bounds.width + padding * 2,
            height: bounds.height + padding * 2
        }
    }

    /**
     * Returns indexed elements by type.
     * @param {{ elementsByType: Map<string, object[]> }} index Element index.
     * @param {string} type Element type.
     * @returns {object[]}
     */
    static #all(index, type) {
        return index.elementsByType.get(type) || []
    }

    /**
     * Resolves an element center.
     * @param {object} element Element row.
     * @returns {{ x: number, y: number } | null}
     */
    static #center(element) {
        return CircuitJsonSchematicSvgRenderer.#point(
            element?.center || element
        )
    }

    /**
     * Resolves an element size.
     * @param {object} element Element row.
     * @returns {{ width: number, height: number } | null}
     */
    static #size(element) {
        return CircuitJsonUnits.optionalSize(element?.size || element)
    }

    /**
     * Resolves a point.
     * @param {object | null | undefined} value Point candidate.
     * @returns {{ x: number, y: number } | null}
     */
    static #point(value) {
        return CircuitJsonUnits.optionalPoint(value)
    }

    /**
     * Resolves path points from common element fields.
     * @param {object} element Element row.
     * @returns {{ x: number, y: number }[]}
     */
    static #points(element) {
        const points = Array.isArray(element?.points)
            ? element.points
            : Array.isArray(element?.path)
              ? element.path
              : []
        return points
            .map((point) => CircuitJsonSchematicSvgRenderer.#point(point))
            .filter(Boolean)
    }

    /**
     * Builds SVG rect attributes for a center/size element.
     * @param {object} element Element row.
     * @returns {string}
     */
    static #rectAttributes(element) {
        const center = CircuitJsonSchematicSvgRenderer.#center(element)
        const size = CircuitJsonSchematicSvgRenderer.#size(element)
        if (!center || !size) return ''
        return (
            'x="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(
                center.x - size.width / 2
            ) +
            '" y="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(
                center.y - size.height / 2
            ) +
            '" width="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(size.width) +
            '" height="' +
            CircuitJsonSchematicSvgRenderer.#formatNumber(size.height) +
            '"'
        )
    }

    /**
     * Resolves one point on a circle.
     * @param {{ x: number, y: number }} center Circle center.
     * @param {number} radius Circle radius.
     * @param {number} angle Angle in degrees.
     * @returns {{ x: number, y: number }}
     */
    static #polarPoint(center, radius, angle) {
        const radians = (angle * Math.PI) / 180
        return {
            x: center.x + Math.cos(radians) * radius,
            y: center.y + Math.sin(radians) * radius
        }
    }

    /**
     * Resolves the positive span for an SVG sweep direction.
     * @param {number} start Start angle in degrees.
     * @param {number} end End angle in degrees.
     * @param {0 | 1} sweep SVG sweep flag.
     * @returns {number} Directed span in degrees.
     */
    static #directedAngleSpan(start, end, sweep) {
        const difference = sweep ? end - start : start - end
        const span = ((difference % 360) + 360) % 360
        return span === 0 && start !== end ? 360 : span
    }

    /**
     * Builds a polyline point string.
     * @param {{ x: number, y: number }[]} points Points.
     * @returns {string}
     */
    static #pointsAttribute(points) {
        return points
            .map(
                (point) =>
                    CircuitJsonSchematicSvgRenderer.#formatNumber(point.x) +
                    ',' +
                    CircuitJsonSchematicSvgRenderer.#formatNumber(point.y)
            )
            .join(' ')
    }

    /**
     * Formats a viewBox record.
     * @param {{ minX: number, minY: number, width: number, height: number }} viewBox ViewBox record.
     * @returns {string}
     */
    static #formatViewBox(viewBox) {
        return [viewBox.minX, viewBox.minY, viewBox.width, viewBox.height]
            .map((value) =>
                CircuitJsonSchematicSvgRenderer.#formatNumber(value)
            )
            .join(' ')
    }

    /**
     * Formats one SVG number.
     * @param {number} value Number.
     * @returns {string}
     */
    static #formatNumber(value) {
        const number = Number(value)
        if (!Number.isFinite(number)) return '0'
        return Number(number.toFixed(6)).toString()
    }

    /**
     * Escapes markup text.
     * @param {unknown} value Raw value.
     * @returns {string}
     */
    static #escapeHtml(value) {
        return SafeXmlText.escape(value)
    }
}
