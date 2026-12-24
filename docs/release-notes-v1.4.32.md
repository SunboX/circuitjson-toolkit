# circuitjson-toolkit 1.4.32

A progress bar can follow the loading time, also while a single large file is read.

## Progress within a document

- `ProjectLoader.loadAsync()` takes `documentProgress: true`. Rows of the stage `project` then name
  the step that the running file is in (`document`) and state the work of the whole project (`work`):
  how much is done, where the running step ends, and how much there is.
- Work is counted in the milliseconds that it usually takes. The share that is done is the share of
  the loading time that is over, so a bar runs steadily.
- A step is told when it begins, further rows follow at most every 50 milliseconds.

## For loaders of source formats

- `WorkProgress` (`circuitjson-toolkit/parser`) lets every function below a loader tell how far it is.
  Without a listener it only runs the work.
- `ProjectProgress` (`circuitjson-toolkit/project`) turns this into the rows of a project.
- [Progress of a load](progress.md) describes both with examples.

## Compatibility

- Without the option the rows are the same as in 1.4.31, and results are always the same.
- `ToolkitProgress.create()` and the worker protocol take the new field `work`.
