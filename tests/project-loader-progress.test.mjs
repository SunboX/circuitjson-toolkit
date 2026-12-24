import assert from 'node:assert/strict'
import test from 'node:test'

import { ProjectLoader } from '../src/project.mjs'

/**
 * Creates a CircuitJSON file with some resistors.
 * @param {string} name File name.
 * @param {number} count Number of resistors.
 * @returns {{ name: string, data: string }}
 */
function createEntry(name, count) {
    return {
        name,
        data: JSON.stringify(
            Array.from({ length: count }, (_, index) => ({
                type: 'source_component',
                source_component_id: 'part-' + index,
                ftype: 'simple_resistor',
                name: 'R' + index,
                resistance: 100
            }))
        )
    }
}

/**
 * Loads files and collects the progress.
 * @param {{ name: string, data: string }[]} entries Files.
 * @param {object} [options] Loader options.
 * @returns {Promise<{ result: object, rows: object[] }>}
 */
async function load(entries, options = {}) {
    const rows = []
    const result = await ProjectLoader.loadAsync(entries, {
        worker: false,
        onProgress: (row) => rows.push(row),
        ...options
    })

    return { result, rows }
}

test('a loader tells the steps of each document on request', async (t) => {
    let now = 0
    t.mock.method(Date, 'now', () => (now += 20))
    const { rows } = await load(
        [createEntry('large.json', 900), createEntry('small.json', 3)],
        { documentProgress: true }
    )
    const project = rows.filter(({ stage }) => stage === 'project')

    assert.deepEqual(
        project
            .filter(({ document }) => !document)
            .map(({ completed }) => completed),
        [0, 1, 2]
    )
    for (const name of ['large.json', 'small.json']) {
        const phases = project
            .filter(({ detail, document }) => document && detail === name)
            .map(({ document }) => document.phase)
        assert.deepEqual([...new Set(phases)], ['decode', 'validate'])
    }

    // The larger file is more work, and all of it adds up to the whole.
    const { total } = project[0].work
    const work = project.map((row) => row.work)
    assert.ok(work.every((row) => row.total === total))
    assert.ok(
        work.every(
            ({ completed }, index) =>
                !index || completed >= work[index - 1].completed
        )
    )
    const [, first, last] = project.filter(({ document }) => !document)
    assert.ok(first.work.completed > 0.6 * total)
    assert.equal(last.work.completed, total)

    // A single file moves on in many steps.
    const inside = project.filter(({ detail }) => detail === 'large.json')
    assert.ok(inside.length > 20, inside.length + ' rows')
})

test('the rows stay the same without the request', async () => {
    const { rows } = await load([createEntry('board.json', 3)])

    assert.deepEqual(
        rows.map(({ stage }) => stage),
        ['detect', 'project', 'project', 'complete']
    )
    assert.ok(rows.every((row) => !('document' in row) && !('work' in row)))
})

test('whoever watches gets the same result', async () => {
    const entries = [createEntry('board.json', 40), createEntry('b.json', 2)]
    const { result } = await load(entries, { documentProgress: true })

    assert.deepEqual(result, (await load(entries)).result)
    assert.deepEqual(result, ProjectLoader.load(entries))
})

test('a file that cannot be read counts as done', async () => {
    const { result, rows } = await load(
        [{ name: 'broken.json', data: '[{' }, createEntry('good.json', 2)],
        { documentProgress: true }
    )
    const { work } = rows.filter(({ stage }) => stage === 'project').at(-1)

    assert.equal(result.documents.length, 1)
    assert.equal(work.completed, work.total)
})

test('a listener that fails does not make a file unreadable', async () => {
    for (const isInside of [false, true]) {
        const onProgress = (row) => {
            if (Boolean(row.document) === isInside) throw new Error('no bar')
        }

        await assert.rejects(
            ProjectLoader.loadAsync([createEntry('board.json', 3)], {
                worker: false,
                documentProgress: true,
                onProgress
            }),
            /^Error: no bar$/
        )
    }
})
