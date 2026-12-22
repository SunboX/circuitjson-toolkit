import { CircuitJsonPcbPrimitiveBuilder } from './CircuitJsonPcbPrimitiveBuilder.mjs'
import { CircuitJsonDocumentContext } from './context/CircuitJsonDocumentContext.mjs'
import { CircuitJsonRowAxis } from './context/CircuitJsonRowAxis.mjs'

/**
 * Tells how the board and schematic rows of a CircuitJSON model count.
 * CircuitJSON counts `y` up. The toolkits for KiCad and Altium Designer write
 * boards and sheets that count it down instead, and name the source.
 */
export class CircuitJsonRowConventions {
    /**
     * Resolves the direction in which the rows of a document count `y`.
     * @param {object | object[]} documentModel DocumentResult, CircuitJSON model, or prepared context.
     * @returns {'up' | 'down'} Direction of `y` on the sheet, or on the board as seen from the top.
     */
    static yAxis(documentModel) {
        const isContext = documentModel instanceof CircuitJsonDocumentContext
        const source = isContext
            ? documentModel.source
            : CircuitJsonRowAxis.ownData(documentModel, 'source')
        const model = isContext
            ? documentModel.model
            : CircuitJsonRowAxis.ownData(documentModel, 'model')

        return CircuitJsonRowAxis.resolve(
            Array.isArray(model)
                ? model
                : CircuitJsonPcbPrimitiveBuilder.elements(documentModel),
            CircuitJsonRowAxis.ownData(source, 'format')
        )
    }
}
