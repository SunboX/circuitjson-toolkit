import { CircuitJsonElementValidator } from '../CircuitJsonElementValidator.mjs'
import { StructuredCloneAdoption } from './StructuredCloneAdoption.mjs'

const PROVEN_MODELS = new WeakSet()
const validateCircuitJsonModel = CircuitJsonElementValidator.validateModel.bind(
    CircuitJsonElementValidator
)

/**
 * Owns the unforgeable deep-validation authority used by document sealing.
 */
export class CircuitJsonValidationAuthority {
    /**
     * Validates and freezes one model before granting private sealing authority.
     * @param {unknown} model CircuitJSON model candidate.
     * @returns {string[]} Validation errors.
     */
    static validateAndFreeze(model) {
        const errors = validateCircuitJsonModel(model, { freeze: true })
        if (errors.length === 0) PROVEN_MODELS.add(model)
        return errors
    }

    /**
     * Freezes the model of a received message in bounded slices and grants it
     * the same authority. Its sender has validated it, which the host vouches
     * for, so its elements are not checked a second time.
     * @param {unknown} model CircuitJSON model of the message.
     * @param {() => Promise<void> | void} yieldControl Host scheduler.
     * @returns {Promise<boolean>} Whether the model is frozen. Otherwise it holds something that no validated model has.
     */
    static async sealReceivedAsync(model, yieldControl) {
        const sealed =
            Array.isArray(model) &&
            (await StructuredCloneAdoption.sealReceivedAsync(
                model,
                yieldControl,
                { allowsBinary: false }
            ))
        if (sealed) PROVEN_MODELS.add(model)
        return sealed
    }

    /**
     * Tests the module-private authority for one exact deeply frozen model.
     * @param {unknown} model Model candidate.
     * @returns {boolean} Whether validation granted sealing authority.
     */
    static permitsSeal(model) {
        return Boolean(
            model &&
            typeof model === 'object' &&
            PROVEN_MODELS.has(model) &&
            Object.isFrozen(model)
        )
    }
}

Object.freeze(CircuitJsonValidationAuthority.prototype)
Object.freeze(CircuitJsonValidationAuthority)
