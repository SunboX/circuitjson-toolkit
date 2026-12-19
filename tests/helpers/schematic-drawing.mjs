/**
 * Builds one source component with its drawn counterpart.
 * @param {string} key Identifier suffix and component name.
 * @param {Record<string, unknown>} [fields] Field overrides of the drawn row.
 * @returns {Record<string, unknown>[]} Source and schematic component rows.
 */
export function component(key, fields = {}) {
    return [
        {
            type: 'source_component',
            source_component_id: 'source_' + key,
            name: key,
            ftype: 'simple_chip'
        },
        {
            type: 'schematic_component',
            schematic_component_id: 'drawn_' + key,
            source_component_id: 'source_' + key,
            center: { x: 0, y: 0 },
            size: { width: 4, height: 4 },
            ...fields
        }
    ]
}

/**
 * Builds one source port with its drawn counterpart.
 * @param {string} key Identifier suffix.
 * @param {string} owner Component key.
 * @param {Record<string, unknown>} fields Field overrides of the drawn row.
 * @param {Record<string, unknown>} [source] Field overrides of the source row.
 * @returns {Record<string, unknown>[]} Source and schematic port rows.
 */
export function port(key, owner, fields, source = {}) {
    return [
        {
            type: 'source_port',
            source_port_id: 'source_port_' + key,
            source_component_id: 'source_' + owner,
            name: key,
            ...source
        },
        {
            type: 'schematic_port',
            schematic_port_id: 'port_' + key,
            source_port_id: 'source_port_' + key,
            schematic_component_id: 'drawn_' + owner,
            ...fields
        }
    ]
}

/**
 * Builds one schematic text row.
 * @param {string} key Identifier suffix.
 * @param {Record<string, unknown>} fields Field overrides.
 * @returns {Record<string, unknown>} Text row.
 */
export function text(key, fields) {
    return {
        type: 'schematic_text',
        schematic_text_id: 'text_' + key,
        text: key,
        position: { x: 0, y: 0 },
        ...fields
    }
}

/**
 * Builds one schematic line row.
 * @param {string} key Identifier suffix.
 * @param {Record<string, unknown>} [fields] Field overrides.
 * @returns {Record<string, unknown>} Line row.
 */
export function line(key, fields = {}) {
    return {
        type: 'schematic_line',
        schematic_line_id: 'line_' + key,
        x1: 0,
        y1: 0,
        x2: 4,
        y2: 0,
        ...fields
    }
}

/**
 * Reads the attributes of every element with one exact class.
 * @param {string} svg Drawing markup.
 * @param {string} className Exact class attribute.
 * @returns {Record<string, string>[]} Attributes in drawing order, the plain text content as `text`.
 */
export function elements(svg, className) {
    const pattern = new RegExp(
        '<([a-z]+)(?=[^>]* class="' + className + '")([^>]*)>([^<]*)',
        'gu'
    )
    return [...svg.matchAll(pattern)].map(([, tag, attributes, content]) => ({
        ...Object.fromEntries(
            [...attributes.matchAll(/ ([a-z0-9-]+)="([^"]*)"/gu)].map(
                ([, name, value]) => [name, value]
            )
        ),
        tag,
        text: content
    }))
}

/**
 * Reads the attributes of the root element.
 * @param {string} svg Drawing markup.
 * @returns {Record<string, string>} Root attributes.
 */
export function root(svg) {
    return elements(svg, 'schematic-svg schematic-svg--circuitjson')[0]
}

/**
 * Reads the visible area of a drawing.
 * @param {string} svg Drawing markup.
 * @returns {{ minX: number, minY: number, maxX: number, maxY: number }} Visible area.
 */
export function visibleArea(svg) {
    const [minX, minY, width, height] = /viewBox="([^"]+)"/u
        .exec(svg)[1]
        .split(' ')
        .map(Number)
    return { minX, minY, maxX: minX + width, maxY: minY + height }
}
