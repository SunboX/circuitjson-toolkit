import assert from 'node:assert/strict'
import test from 'node:test'

import { WorkProgress } from '../src/parser.mjs'
import { ProjectProgress } from '../src/project.mjs'

/**
 * Follows a project with a clock that only the test moves on.
 * @param {import('node:test').TestContext} t Running test.
 * @param {{ name: string, duration: number }[]} documents Documents with their usual milliseconds.
 * @param {number} [rest] Milliseconds of the work after the last document.
 * @returns {{ progress: ProjectProgress, rows: object[], clock: { now: number } }}
 */
function follow(t, documents, rest) {
    const clock = { now: 1e6 }
    t.mock.method(Date, 'now', () => clock.now)
    const rows = []
    const progress = new ProjectProgress(
        documents,
        (row) => rows.push(row),
        rest
    )

    return { progress, rows, clock }
}

/**
 * Counts through a loop the way the parsers do.
 * @param {number} total Number of its rounds.
 * @param {(index: number) => void} [step] Runs in every round.
 * @returns {number[]} Rounds in which the loop has told how far it is.
 */
function countThrough(total, step = () => {}) {
    const told = []
    let stop = 0
    for (let index = 0; index < total; index += 1) {
        step(index)
        if (index + 1 >= stop) {
            stop = WorkProgress.count(index + 1, total)
            told.push(index + 1)
        }
    }

    return told
}

test('documents count with the time that they usually take', (t) => {
    const { progress } = follow(
        t,
        [
            { name: 'small', duration: 10 },
            { name: 'large', duration: 30 }
        ],
        10
    )
    assert.deepEqual(progress.work, { completed: 0, stepEnd: 0, total: 50 })

    const seen = []
    const look = () => seen.push(progress.work)
    assert.equal(
        progress.read(0, () => {
            look()
            return 'read'
        }),
        'read'
    )
    look()
    progress.read(1, look)
    progress.finish(look)
    look()

    assert.deepEqual(seen, [
        { completed: 0, stepEnd: 10, total: 50 },
        { completed: 10, stepEnd: 10, total: 50 },
        { completed: 10, stepEnd: 40, total: 50 },
        { completed: 40, stepEnd: 50, total: 50 },
        { completed: 50, stepEnd: 50, total: 50 }
    ])
})

test('parts follow each other and share the time of the part around them', (t) => {
    const { progress } = follow(t, [{ name: 'board', duration: 100 }])
    const seen = []
    const look = () => {
        const { completed, stepEnd } = progress.work
        seen.push([completed, stepEnd])
    }

    progress.read(0, () => {
        WorkProgress.part(0.6, () => {
            WorkProgress.part(0.5, () => {
                WorkProgress.at(5, 10)
                look()
            })
            look()
            WorkProgress.part(0.25, look)
        })
        look()
        // More than what is left is all that is left.
        WorkProgress.part(1, look)
    })

    assert.deepEqual(seen, [
        [15, 30],
        [30, 60],
        [30, 45],
        [60, 100],
        [60, 100]
    ])
})

test('the work never counts back', (t) => {
    const { progress } = follow(t, [{ name: 'board', duration: 100 }])

    progress.read(0, () => {
        WorkProgress.at(6, 10)
        WorkProgress.at(2, 10)
        assert.equal(progress.work.completed, 60)
        WorkProgress.at(30, 10)
        assert.equal(progress.work.completed, 100)
        WorkProgress.at(0, 0)
        assert.equal(progress.work.completed, 100)
    })
})

test('a step is told when it begins, and its objects in a steady pace', (t) => {
    const { progress, rows, clock } = follow(t, [
        { name: 'first', duration: 1 },
        { name: 'board', duration: 100 }
    ])
    progress.read(0, () => {})
    progress.read(1, () =>
        WorkProgress.part(
            0.5,
            () => countThrough(100, () => (clock.now += 4)),
            'records'
        )
    )

    const [start, ...counts] = rows
    assert.deepEqual(start, {
        stage: 'project',
        completed: 1,
        total: 2,
        detail: 'board',
        document: { phase: 'records' },
        work: { completed: 1, stepEnd: 51, total: 101 }
    })
    // 400 ms have room for one row every 50 ms.
    assert.ok(counts.length >= 7 && counts.length <= 9, counts.length + '')
    assert.deepEqual(counts.at(-1).document, {
        phase: 'records',
        completed: 100,
        total: 100
    })
    assert.equal(counts.at(-1).work.completed, 51)
    for (const [index, { document, work }] of counts.entries()) {
        const { completed } = document
        assert.ok(!index || completed > counts[index - 1].document.completed)
        assert.ok(Math.abs(work.completed - (1 + completed / 2)) < 1e-9)
    }
})

test('a loop whose numbers say nothing is told without them', (t) => {
    const { progress, rows, clock } = follow(t, [{ name: 'text', duration: 9 }])
    progress.read(0, () => {
        // Nothing is told as long as no step has a name.
        clock.now += 1000
        WorkProgress.at(1, 100)
        assert.deepEqual(rows, [])
        WorkProgress.part(
            1,
            () => {
                clock.now += 1000
                WorkProgress.at(50, 100)
            },
            'decode'
        )
    })

    assert.deepEqual(
        rows.map(({ document }) => document),
        [{ phase: 'decode' }, { phase: 'decode' }]
    )
})

test('many small documents do not flood the listener', (t) => {
    const documents = Array.from({ length: 1000 }, (_, index) => ({
        name: 'sheet-' + index,
        duration: 1
    }))
    const { progress, rows, clock } = follow(t, documents)
    for (const index of documents.keys()) {
        progress.read(index, () => {
            WorkProgress.part(0.5, () => (clock.now += 1), 'decode')
            WorkProgress.part(0.5, () => countThrough(3), 'validate')
        })
    }

    // The first steps come at once, and then one row every 50 ms.
    assert.ok(rows.length >= 20, rows.length + '')
    assert.ok(rows.length <= 60, rows.length + '')
})

test('a long loop reads the clock only now and then', (t) => {
    const { progress } = follow(t, [{ name: 'board', duration: 100 }])
    progress.read(0, () => {
        const told = countThrough(100000)
        assert.ok(told.length > 100 && told.length <= 257, told.length + '')
        assert.equal(told.at(-1), 100000)
        assert.deepEqual(countThrough(3), [1, 2, 3])
    })
})

test('work runs the same way when nobody follows', () => {
    assert.equal(
        WorkProgress.part(0.5, () => 'done', 'decode'),
        'done'
    )
    assert.deepEqual(countThrough(1000), [1])

    const progress = new ProjectProgress([{ name: 'board', duration: 100 }])
    const read = () => {
        assert.deepEqual(countThrough(1000), [1])
        return 'read'
    }
    assert.equal(progress.read(0, read), 'read')
    assert.equal(progress.finish(read), 'read')
    assert.equal(progress.work, undefined)
})

test('an error ends the work and leaves nobody following', (t) => {
    const { progress } = follow(t, [{ name: 'broken', duration: 40 }], 60)

    assert.throws(
        () =>
            progress.read(0, () =>
                WorkProgress.part(0.1, () => {
                    throw new Error('unreadable')
                })
            ),
        /unreadable/
    )
    assert.deepEqual(progress.work, { completed: 40, stepEnd: 40, total: 100 })
    assert.deepEqual(countThrough(1000), [1])
})

test('functions of the caller are no part of the load', (t) => {
    const clock = { now: 1e6 }
    t.mock.method(Date, 'now', () => clock.now)
    const other = () => {
        // For example a parser for another file.
        clock.now += 100
        WorkProgress.part(1, () => WorkProgress.at(1, 1), 'other')
    }
    const rows = []
    const progress = new ProjectProgress(
        [{ name: 'board', duration: 100 }],
        (row) => {
            rows.push(row)
            other()
        }
    )
    progress.read(0, () => {
        WorkProgress.part(0.5, () => WorkProgress.during(null, other), 'decode')
        assert.equal(progress.work.completed, 50)
    })

    assert.ok(rows.length > 0)
    assert.ok(rows.every(({ document }) => document.phase === 'decode'))
})

test('an error of the listener comes after the document', (t) => {
    const clock = { now: 1e6 }
    t.mock.method(Date, 'now', () => clock.now)
    let calls = 0
    const progress = new ProjectProgress(
        [{ name: 'board', duration: 10 }],
        () => {
            calls += 1
            throw new Error('no room for a bar')
        }
    )
    let isRead = false

    assert.throws(
        () =>
            progress.read(0, () => {
                WorkProgress.part(0.5, () => (clock.now += 100), 'decode')
                WorkProgress.part(0.5, () => (clock.now += 100), 'validate')
                isRead = true
            }),
        /no room for a bar/
    )
    assert.equal(isRead, true)
    assert.equal(calls, 1)
})

test('the work after the last document has a name of its own', (t) => {
    const { progress, rows } = follow(t, [{ name: 'layer', duration: 10 }], 30)
    progress.read(0, () => {})
    progress.finish(() => WorkProgress.part(1, () => {}, 'adapt'), 'package')

    assert.deepEqual(rows, [
        {
            stage: 'project',
            completed: 1,
            total: 1,
            detail: 'package',
            document: { phase: 'adapt' },
            work: { completed: 10, stepEnd: 40, total: 40 }
        }
    ])
})
