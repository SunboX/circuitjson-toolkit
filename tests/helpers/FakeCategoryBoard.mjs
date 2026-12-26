/** Edge length of the square that every object of the board has for itself. */
const CELL = 10

/** Parts of the board by the side that they lie on. */
const PARTS = { top: 'part_top', bottom: 'part_bottom' }

/**
 * Builds the corners of a rectangle around the middle of a square.
 * @param {number} x Middle of the square.
 * @param {number} [half] Half of the edge length.
 * @returns {{ x: number, y: number }[]}
 */
const corners = (x, half = 1) => [
    { x: x - half, y: CELL / 2 - half },
    { x: x + half, y: CELL / 2 - half },
    { x: x + half, y: CELL / 2 + half },
    { x: x - half, y: CELL / 2 + half }
]

/**
 * Lists one object for every way in which a row can tell its categories: a
 * name, the categories, and the fields of the row at the middle of its square.
 * @type {[string, string[], (x: number, y: number) => object][]}
 */
const OBJECTS = [
    [
        'pad of the board',
        ['pads'],
        (x, y) => ({ type: 'pcb_smtpad', shape: 'circle', x, y, radius: 1 })
    ],
    [
        'pad of a part',
        ['components-top', 'pads'],
        (x, y) => ({
            type: 'pcb_smtpad',
            pcb_component_id: PARTS.top,
            shape: 'rect',
            x,
            y,
            width: 2,
            height: 1
        })
    ],
    [
        'pad of a part on the bottom',
        ['components-bottom', 'pads'],
        (x, y) => ({
            type: 'pcb_smtpad',
            pcb_component_id: PARTS.bottom,
            layer: 'bottom',
            shape: 'rect',
            x,
            y,
            width: 2,
            height: 1
        })
    ],
    [
        'ring of a via',
        ['vias'],
        (x, y) => ({
            type: 'pcb_smtpad',
            source_type: 'via',
            shape: 'circle',
            x,
            y,
            radius: 1
        })
    ],
    [
        'track',
        ['tracks'],
        (x, y) => ({
            type: 'pcb_trace',
            route: [x - 1, x + 1].map((end) => ({
                route_type: 'wire',
                x: end,
                y,
                width: 0.4,
                layer: 'top'
            }))
        })
    ],
    [
        'line of a part on copper',
        ['components-top', 'tracks'],
        (x, y) => ({
            type: 'pcb_trace',
            pcb_component_id: PARTS.top,
            source_type: 'line',
            route: [x - 1, x + 1].map((end) => ({
                route_type: 'wire',
                x: end,
                y,
                width: 0.4,
                layer: 'top'
            }))
        })
    ],
    [
        'via',
        ['vias'],
        (x, y) => ({
            type: 'pcb_via',
            x,
            y,
            outer_diameter: 2,
            hole_diameter: 1,
            layers: ['top', 'bottom']
        })
    ],
    [
        'drilled pad',
        ['components-top', 'pads'],
        (x, y) => ({
            type: 'pcb_plated_hole',
            pcb_component_id: PARTS.top,
            shape: 'circle',
            x,
            y,
            outer_diameter: 2,
            hole_diameter: 1,
            layers: ['top', 'bottom']
        })
    ],
    [
        'slot with copper on two sides',
        ['pads'],
        (x, y) => ({
            type: 'pcb_plated_hole',
            shape: 'pill',
            ccw_rotation: 0,
            x,
            y,
            outer_width: 3,
            outer_height: 1,
            hole_width: 2,
            hole_height: 1,
            layers: ['top', 'bottom']
        })
    ],
    [
        'plated hole without copper around it',
        ['holes'],
        (x, y) => ({
            type: 'pcb_plated_hole',
            shape: 'circle',
            x,
            y,
            outer_diameter: 1,
            hole_diameter: 1,
            layers: ['top', 'bottom']
        })
    ],
    [
        'hole of a part',
        ['components-bottom', 'holes'],
        (x, y) => ({
            type: 'pcb_hole',
            pcb_component_id: PARTS.bottom,
            hole_shape: 'circle',
            x,
            y,
            hole_diameter: 1
        })
    ],
    [
        'area',
        ['zones'],
        (x) => ({
            type: 'pcb_copper_pour',
            layer: 'top',
            shape: 'polygon',
            points: corners(x)
        })
    ],
    [
        'line around an area',
        ['zones'],
        (x, y) => ({
            type: 'pcb_trace',
            pcb_copper_pour_id: 'some_area',
            source_type: 'polygon',
            route: [x - 1, x + 1].map((end) => ({
                route_type: 'wire',
                x: end,
                y,
                width: 0.4,
                layer: 'top'
            }))
        })
    ],
    [
        'pad that is stated as an area',
        ['pads'],
        (x) => ({
            type: 'pcb_copper_pour',
            source_type: 'pad',
            layer: 'top',
            shape: 'polygon',
            points: corners(x)
        })
    ],
    [
        'track that is stated as an area',
        ['tracks'],
        (x) => ({
            type: 'pcb_copper_pour',
            source_type: 'track',
            layer: 'top',
            shape: 'polygon',
            points: corners(x)
        })
    ],
    [
        'line on the silkscreen',
        ['components-top', 'silkscreen'],
        (x, y) => ({
            type: 'pcb_silkscreen_line',
            pcb_component_id: PARTS.top,
            layer: 'top',
            x1: x - 1,
            y1: y,
            x2: x + 1,
            y2: y,
            stroke_width: 0.2
        })
    ],
    [
        'text on the back of a part',
        ['components-top', 'silkscreen', 'footprint-text'],
        (x, y) => ({
            type: 'pcb_silkscreen_text',
            pcb_component_id: PARTS.top,
            layer: 'bottom',
            text: 'BACK',
            anchor_position: { x, y }
        })
    ],
    [
        'area that is filled on the silkscreen',
        ['silkscreen', 'zones'],
        (x, y) => ({
            type: 'pcb_note_rect',
            source_layer: 'F.SilkS',
            source_type: 'zone',
            layer: 'top',
            center: { x, y },
            width: 2,
            height: 2
        })
    ],
    [
        'text of the board on the silkscreen',
        ['silkscreen', 'footprint-text'],
        (x, y) => ({
            type: 'pcb_note_text',
            source_layer: 'Top Overlay',
            layer: 'top',
            text: 'BOARD',
            anchor_position: { x, y }
        })
    ],
    [
        'text on copper',
        ['footprint-text'],
        (x, y) => ({
            type: 'pcb_note_text',
            source_layer: 'F.Cu',
            layer: 'top',
            text: 'COPPER',
            anchor_position: { x, y }
        })
    ],
    [
        'lines on the solder mask',
        ['components-bottom', 'solder-mask'],
        (x) => ({
            type: 'pcb_note_path',
            pcb_component_id: PARTS.bottom,
            source_layer: 'F.Mask',
            layer: 'top',
            route: corners(x)
        })
    ],
    [
        'rectangle on the solder paste',
        ['components-top', 'solder-paste'],
        (x, y) => ({
            type: 'pcb_fabrication_note_rect',
            pcb_component_id: PARTS.top,
            source_layer: 'F.Paste',
            layer: 'top',
            center: { x, y },
            width: 2,
            height: 2
        })
    ],
    [
        'solder paste',
        ['components-top', 'solder-paste'],
        (x, y) => ({
            type: 'pcb_solder_paste',
            pcb_component_id: PARTS.top,
            shape: 'rect',
            layer: 'top',
            x,
            y,
            width: 2,
            height: 2
        })
    ],
    [
        'note without a layer of its own',
        ['fabrication', 'footprint-text'],
        (x, y) => ({
            type: 'pcb_note_text',
            layer: 'top',
            text: 'NOTE',
            anchor_position: { x, y }
        })
    ],
    [
        'text for the fabrication of a part',
        ['components-top', 'fabrication', 'footprint-text'],
        (x, y) => ({
            type: 'pcb_fabrication_note_text',
            pcb_component_id: PARTS.top,
            source_layer: 'F.Fab',
            layer: 'top',
            text: 'FAB',
            anchor_position: { x, y }
        })
    ],
    [
        'dimension with letters',
        ['fabrication'],
        (x, y) => ({
            type: 'pcb_fabrication_note_dimension',
            layer: 'top',
            from: { x: x - 1, y },
            to: { x: x + 1, y },
            text: '2 mm'
        })
    ],
    [
        'courtyard',
        ['components-top', 'courtyards'],
        (x, y) => ({
            type: 'pcb_courtyard_rect',
            pcb_component_id: PARTS.top,
            layer: 'top',
            center: { x, y },
            width: 4,
            height: 4
        })
    ],
    [
        'courtyard in the notes',
        ['components-bottom', 'courtyards'],
        (x) => ({
            type: 'pcb_note_path',
            pcb_component_id: PARTS.bottom,
            source_layer: 'B.CrtYd',
            layer: 'bottom',
            route: corners(x, 2)
        })
    ],
    [
        'keepout of a part',
        ['components-bottom', 'keepouts'],
        (x, y) => ({
            type: 'pcb_keepout',
            pcb_component_id: PARTS.bottom,
            shape: 'rect',
            layers: ['top'],
            center: { x, y },
            width: 2,
            height: 2
        })
    ],
    [
        'cutout',
        ['page'],
        (x, y) => ({
            type: 'pcb_cutout',
            shape: 'rect',
            center: { x, y },
            width: 2,
            height: 2
        })
    ]
]

/**
 * A made-up board that shows every category of objects. All objects lie in a
 * row and each has a square of the board for itself.
 */
export class FakeCategoryBoard {
    /**
     * Lists the objects with their place and with the categories that they
     * belong to.
     * @returns {{ name: string, id: string, categories: string[], row: object, center: { x: number, y: number }, bounds: { minX: number, minY: number, maxX: number, maxY: number } }[]}
     */
    static objects() {
        return OBJECTS.map(([name, categories, fields], index) => {
            const center = { x: (index + 0.5) * CELL, y: CELL / 2 }
            const { type, ...row } = fields(center.x, center.y)
            const id = 'object_' + String(index).padStart(2, '0')
            return {
                name,
                id,
                categories,
                row: { type, [type + '_id']: id, layer: 'top', ...row },
                center,
                bounds: {
                    minX: index * CELL + 1,
                    minY: 1,
                    maxX: (index + 1) * CELL - 1,
                    maxY: CELL - 1
                }
            }
        })
    }

    /**
     * Builds the rows of the whole board.
     * @returns {object[]} CircuitJSON rows.
     */
    static rows() {
        const objects = FakeCategoryBoard.objects()
        return [
            {
                type: 'pcb_board',
                pcb_board_id: 'board',
                center: { x: (objects.length * CELL) / 2, y: CELL / 2 },
                width: objects.length * CELL,
                height: CELL
            },
            ...Object.entries(PARTS).flatMap(([side, id], index) => [
                {
                    type: 'source_component',
                    source_component_id: 'source_' + id,
                    name: 'U' + (index + 1)
                },
                {
                    type: 'pcb_component',
                    pcb_component_id: id,
                    source_component_id: 'source_' + id,
                    center: { x: 0, y: 0 },
                    layer: side,
                    rotation: 0,
                    width: 1,
                    height: 1
                }
            ]),
            ...objects.map(({ row }) => row)
        ]
    }
}
