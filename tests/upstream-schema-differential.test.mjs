import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { z } from 'zod'

import { any_circuit_element as upstreamElement } from 'circuit-json'

import { CircuitJsonUpstreamContractMerger } from '../scripts/CircuitJsonUpstreamContractMerger.mjs'
import { CircuitJsonUpstreamSchemaCompiler } from '../scripts/CircuitJsonUpstreamSchemaCompiler.mjs'
import { CircuitJsonDocument } from '../src/core/CircuitJsonDocument.mjs'
import {
    CIRCUIT_JSON_UPSTREAM_CONTRACT_SCHEMA,
    CIRCUIT_JSON_UPSTREAM_DEFAULT_ID_FIELDS,
    CIRCUIT_JSON_UPSTREAM_ELEMENT_TYPES,
    CIRCUIT_JSON_UPSTREAM_ID_FIELD_EXCEPTIONS,
    CIRCUIT_JSON_UPSTREAM_SCHEMAS,
    CIRCUIT_JSON_UPSTREAM_STATISTICS,
    CIRCUIT_JSON_UPSTREAM_VARIANT_SETS
} from '../src/core/CircuitJsonUpstreamSchema.mjs'

const OMIT = Symbol('omit')
const repositoryRoot = new URL('../', import.meta.url)

/** @param {unknown} value Element candidate. @returns {boolean} Pinned acceptance. */
function upstreamAccepts(value) {
    try {
        return upstreamElement.safeParse(value).success
    } catch {
        return false
    }
}

/** @param {string} file Repository file. @returns {Promise<any>} Parsed JSON. */
async function readJson(file) {
    return JSON.parse(await readFile(new URL(file, repositoryRoot), 'utf8'))
}

/** @returns {Record<string, any>} Generated browser contract body. */
function generatedContract() {
    return {
        schema: CIRCUIT_JSON_UPSTREAM_CONTRACT_SCHEMA,
        elementTypes: CIRCUIT_JSON_UPSTREAM_ELEMENT_TYPES,
        schemas: CIRCUIT_JSON_UPSTREAM_SCHEMAS,
        defaultIdFields: CIRCUIT_JSON_UPSTREAM_DEFAULT_ID_FIELDS,
        idFieldExceptions: CIRCUIT_JSON_UPSTREAM_ID_FIELD_EXCEPTIONS,
        variantSets: CIRCUIT_JSON_UPSTREAM_VARIANT_SETS,
        statistics: CIRCUIT_JSON_UPSTREAM_STATISTICS
    }
}

/** @param {any} schema Zod schema. @returns {any[]} Outer element leaves. */
function elementLeaves(schema) {
    const typeName = schema._def.typeName
    if (typeName === 'ZodUnion' || typeName === 'ZodDiscriminatedUnion') {
        return [...schema._def.options].flatMap(elementLeaves)
    }
    if (
        typeName === 'ZodEffects' &&
        ['ZodUnion', 'ZodDiscriminatedUnion'].includes(
            schema._def.schema._def.typeName
        )
    ) {
        return elementLeaves(schema._def.schema)
    }
    return [schema]
}

/** @param {any} schema Zod schema. @returns {any} Minimal accepted input. */
function sample(schema) {
    const definition = schema._def
    switch (definition.typeName) {
        case 'ZodAny':
        case 'ZodUnknown':
            return null
        case 'ZodBoolean':
            return false
        case 'ZodString': {
            if (definition.checks.some((check) => check.kind === 'endsWith')) {
                return '1mAh'
            }
            if (definition.checks.some((check) => check.kind === 'datetime')) {
                return '2026-07-11T00:00:00Z'
            }
            if (definition.checks.some((check) => check.kind === 'date')) {
                return '2026-07-11'
            }
            if (definition.checks.some((check) => check.kind === 'url')) {
                return 'https://example.test/value'
            }
            const pattern = definition.checks.find(
                (check) => check.kind === 'regex'
            )?.regex
            if (pattern) {
                const match = [
                    '5V',
                    '#aabbcc',
                    'EUR',
                    'DE',
                    'a'.repeat(64)
                ].find((text) => pattern.test(text))
                assert.ok(match, `no sample for ${pattern}`)
                return match
            }
            return 'value'
        }
        case 'ZodNumber': {
            let value = 0
            for (const check of definition.checks) {
                if (check.kind === 'min' && value <= check.value) {
                    value = check.inclusive ? check.value : check.value + 1
                }
                if (check.kind === 'max' && value >= check.value) {
                    value = check.inclusive ? check.value : check.value - 1
                }
            }
            return value
        }
        case 'ZodLiteral':
            return definition.value
        case 'ZodEnum':
            return definition.values[0]
        case 'ZodOptional':
        case 'ZodDefault':
            return OMIT
        case 'ZodNullable':
            return null
        case 'ZodArray': {
            const length =
                definition.exactLength?.value ??
                definition.minLength?.value ??
                0
            return Array.from({ length }, () => sample(definition.type))
        }
        case 'ZodTuple':
            return definition.items.map(sample)
        case 'ZodRecord':
            return {}
        case 'ZodObject': {
            const value = {}
            for (const [key, field] of Object.entries(definition.shape())) {
                const fieldSample = sample(field)
                if (fieldSample !== OMIT) value[key] = fieldSample
            }
            return value
        }
        case 'ZodUnion':
        case 'ZodDiscriminatedUnion': {
            for (const option of definition.options) {
                const candidate = sample(option)
                if (candidate !== OMIT && option.safeParse(candidate).success) {
                    return candidate
                }
            }
            throw new Error('Could not sample upstream union.')
        }
        case 'ZodEffects': {
            const value = sample(definition.schema)
            return refinedSample(value)
        }
        case 'ZodPipeline': {
            const value = sample(definition.in)
            if (value === OMIT) {
                return schema.safeParse(undefined).success ? OMIT : 0.5
            }
            if (schema.safeParse(value).success) return value
            return definition.out._def.typeName === 'ZodNumber' ? 1 : 5
        }
        case 'ZodNever':
            throw new Error('ZodNever has no sample.')
        default:
            throw new Error(
                `Unsupported sample construct: ${definition.typeName}`
            )
    }
}

/** @param {any} value Effects input. @returns {any} Refinement-safe value. */
function refinedSample(value) {
    if (!value || typeof value !== 'object') return value
    if (value.type === 'simulation_voltage_probe') {
        value.signal_input_source_port_id = 'source_port_1'
    }
    if (value.type === 'simulation_current_probe') {
        value.positive_source_port_id = 'source_port_1'
        value.negative_source_port_id = 'source_port_2'
    }
    if (value.type === 'simulation_oscilloscope_trace') {
        value.simulation_voltage_probe_id = 'simulation_voltage_probe_1'
    }
    return value
}

/** @param {any} schema Element schema. @returns {string[]} Required keys. */
function requiredKeys(schema) {
    while (schema._def.typeName === 'ZodEffects') schema = schema._def.schema
    if (schema._def.typeName !== 'ZodObject') return []
    return Object.entries(schema._def.shape())
        .filter(
            ([key, field]) =>
                key !== 'type' &&
                !['ZodOptional', 'ZodDefault'].includes(field._def.typeName)
        )
        .map(([key]) => key)
}

test('generated validator accepts every element the pinned upstream accepts', async () => {
    const { uncheckedRules } = await readJson(
        'spec/circuitjson-schema-snapshot.json'
    )
    const unchecked = new Set(uncheckedRules.map((rule) => rule.split('.')[0]))
    const leaves = elementLeaves(upstreamElement)
    assert.equal(leaves.length > 300, true)
    let rejected = 0

    for (const [index, leaf] of leaves.entries()) {
        const valid = refinedSample(sample(leaf))
        // A sample breaks at most a rule the contract lists as unchecked.
        assert.equal(
            upstreamAccepts(valid) || unchecked.has(valid.type),
            true,
            `upstream leaf ${index}: ${valid.type}`
        )
        assert.equal(
            CircuitJsonDocument.isElement(valid),
            true,
            `local leaf ${index}: ${valid.type}`
        )

        const required = requiredKeys(leaf)[0]
        if (!required) continue
        const invalid = structuredClone(valid)
        delete invalid[required]
        if (!CircuitJsonDocument.isElement(invalid)) {
            rejected += 1
            assert.equal(
                upstreamAccepts(invalid),
                false,
                `required ${invalid.type}.${required}`
            )
        }
    }
    assert.equal(rejected > 250, true, `${rejected} rejected`)
})

test('generated validator repeats the text and number checks of the pinned upstream', () => {
    const samples = new Map(
        elementLeaves(upstreamElement).map((leaf) => {
            const value = refinedSample(sample(leaf))
            return [value.type, value]
        })
    )
    // Upstream requires a picture and its description beside the logo link.
    const document = {
        ...samples.get('datasheet_document'),
        logo_src: 'logo.svg',
        logo_alt: 'Logo'
    }
    const datasheet = samples.get('source_datasheet')
    const url = 'https://example.test/a.pdf'
    const cases = [
        [{ ...document, date: '2026-02-28' }, true],
        [{ ...document, date: '2026-02-30' }, false],
        [{ ...document, logo_href: 'https://example.test/logo' }, true],
        [{ ...document, logo_href: 'ftp://example.test/logo' }, false],
        [{ ...document, logo_href: 'logo' }, false],
        [{ ...datasheet, datasheet_pdf_urls: [url] }, true],
        [{ ...datasheet, datasheet_pdf_urls: ['a.pdf'] }, false]
    ]
    for (const [value, accepted] of cases) {
        assert.equal(upstreamAccepts(value), accepted, JSON.stringify(value))
        assert.equal(
            CircuitJsonDocument.isElement(value),
            accepted,
            JSON.stringify(value)
        )
    }
})

test('generated validator preserves upstream transform rejection boundaries', () => {
    const cases = [
        {
            type: 'source_component',
            source_component_id: 'source_resistor_1',
            name: 'R1',
            ftype: 'simple_resistor',
            resistance: ''
        },
        {
            type: 'source_component',
            source_component_id: 'source_capacitor_1',
            name: 'C1',
            ftype: 'simple_capacitor',
            capacitance: '1 '
        },
        {
            type: 'source_component',
            source_component_id: 'source_inductor_1',
            name: 'L1',
            ftype: 'simple_inductor',
            inductance: ''
        },
        {
            type: 'source_component',
            source_component_id: 'source_current_1',
            name: 'I1',
            ftype: 'simple_current_source',
            current: ' '
        },
        {
            type: 'source_component',
            source_component_id: 'source_crystal_1',
            name: 'Y1',
            ftype: 'simple_crystal',
            frequency: ''
        }
    ]

    for (const value of cases) {
        assert.equal(upstreamAccepts(value), false, value.ftype)
        assert.equal(CircuitJsonDocument.isElement(value), false, value.ftype)
    }

    const accepted = { ...cases[0], resistance: 'not-a-unit' }
    assert.equal(upstreamAccepts(accepted), true)
    assert.equal(CircuitJsonDocument.isElement(accepted), true)
})

test('generated contract exactly matches the pinned union merged with the earlier versions', async () => {
    const history = await readJson('scripts/circuit-json-history.json')
    const source = await readJson('spec/circuitjson-schema-source.json')
    const merged = CircuitJsonUpstreamContractMerger.merge(
        CircuitJsonUpstreamSchemaCompiler.compile(upstreamElement),
        history.contract
    )

    assert.equal(
        CircuitJsonUpstreamSchemaCompiler.checksum(merged),
        source.contractSha256
    )
    // A second pass finds nothing the merged contract does not cover yet.
    assert.deepEqual(
        CircuitJsonUpstreamContractMerger.merge(merged, history.contract),
        merged
    )
    const { uncheckedRules, ...runtime } = merged
    assert.equal(uncheckedRules.length > 0, true)
    assert.deepEqual(generatedContract(), runtime)
    assert.equal(history.versions[0].version, '0.0.446')
    assert.equal(source.earlierVersions.count, history.versions.length)
})

test('schema check mode verifies drift without writing generated artifacts', async () => {
    const synchronization =
        await import('../scripts/sync-circuit-json-schema.mjs')
    assert.equal(
        typeof synchronization.assertCircuitJsonSchemaArtifacts,
        'function'
    )

    const expected = {
        source: { contractSha256: 'expected' },
        snapshot: { elementTypes: ['source_net'] },
        generatedSource: 'generated\n'
    }
    assert.doesNotThrow(() =>
        synchronization.assertCircuitJsonSchemaArtifacts(expected, expected)
    )
    assert.throws(
        () =>
            synchronization.assertCircuitJsonSchemaArtifacts(
                { ...expected, generatedSource: 'stale\n' },
                expected
            ),
        /CircuitJSON schema artifacts are out of sync/u
    )

    const output = execFileSync(
        process.execPath,
        ['scripts/sync-circuit-json-schema.mjs', '--check'],
        { cwd: new URL('.', repositoryRoot) }
    ).toString()
    assert.match(output, /verified without writing/u)
})

test('upstream compiler fails closed on unsupported Zod constructs', () => {
    const unsupported = z.union([
        z.object({ type: z.literal('future_element'), createdAt: z.date() })
    ])
    assert.throws(
        () => CircuitJsonUpstreamSchemaCompiler.compile(unsupported),
        /Unsupported upstream Zod construct: ZodDate/u
    )
})
