# Progress of a load

A loader reports when it begins and after each document. With
`documentProgress: true` it also tells how far it is inside of a document, so a
progress bar keeps moving while a single large file is read:

```js
await ProjectLoader.loadAsync(entries, {
    documentProgress: true,
    onProgress: ({ stage, detail, document, work }) => {
        if (stage !== 'project') return
        bar.value = work.completed / work.total
        label.textContent = [detail, document?.phase].filter(Boolean).join(': ')
    }
})
```

The loaders of all source toolkits take the option, in a worker as well.
`project` rows then carry two more fields:

- `document: { phase, completed?, total? }` is the step that the file in
  `detail` is in, such as `decode`, `adapt`, or `validate`. Steps that count
  something for a reader, such as the records of a board, state the numbers. The
  outer `completed` and `total` still count documents. Rows without this field
  mark the start of the project and the end of each document.
- `work: { completed, stepEnd, total }` is the work of the whole project, counted
  in the milliseconds that it usually takes. `completed / total` is the share of
  the loading time that is over, and `stepEnd / total` the share when the running
  step ends. `completed` never goes back, and `total` stays the same. Files count
  by their size and format, so only the proportions matter and not the speed of
  a computer.

A step is told when it begins. Further rows about it follow at most every 50
milliseconds, and a project of many small documents gets no more rows than that
either. The result is the same with and without the option. An error that
`onProgress` throws rejects the load once the running file is read.
`Parser.parseAsync()` reports stages only.

## For loaders of source formats

`ProjectProgress` and `WorkProgress` make these rows. A loader names its files
with the time that they usually take and runs each of them as a part of the
project. Whatever is called from there can tell how far it is, without a
parameter in every function on the way:

```js
import { WorkProgress } from 'circuitjson-toolkit/parser'
import { ProjectProgress } from 'circuitjson-toolkit/project'

const steps = new ProjectProgress(
    files.map(({ name, bytes }) => ({
        name,
        duration: 1 + bytes.byteLength * 5e-5
    })),
    options.documentProgress ? options.onProgress : undefined
)
for (const [index, file] of files.entries()) {
    steps.read(index, () => {
        const rows = WorkProgress.part(0.6, () => read(file), 'decode')
        WorkProgress.part(1, () => convert(rows), 'adapt')
    })
}
```

- `new ProjectProgress(documents, onProgress?, rest?)` takes the documents in
  the order in which they are read. `rest` is the time of the work after the last
  one, which `finish(work, name?)` runs. `work` holds the amounts for the rows
  that the loader writes itself.
- `WorkProgress.part(share, work, phase?)` runs a part of the work and returns
  its result. The share is that of the part around it, and the next part begins
  where this one ends. A part with a phase is a step that the rows name.
- `WorkProgress.at(completed, total)` tells how far a loop is, and
  `WorkProgress.count(completed, total)` does the same with numbers that a reader
  gets to see. Both return the place at which to ask again, so a loop reads the
  clock at 256 places at most:

    ```js
    let stop = 0
    for (let index = 0; index < rows.length; index += 1) {
        if (index >= stop) stop = WorkProgress.at(index, rows.length)
        convert(rows[index])
    }
    ```

- `WorkProgress.during(null, work)` runs work that is no part of the load, above
  all functions of the caller.

Without a listener, all of them only run the work. Parts have to be synchronous.
