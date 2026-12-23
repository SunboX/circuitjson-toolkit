# circuitjson-toolkit 1.4.29

Boards open, appear, and answer clicks sooner.

## Drawings and clicks

- The model that drawings and clicks share read all rows of a board again, although the document had
  been read and checked before. It now uses the prepared indexes of the document. A board with
  84,000 rows needs 0.6 instead of 2.1 seconds.
- `PcbInteractionPrimitiveModel.buildGeometry()` is new. It returns the model without its reports:
  virtual layers, diagnostics, airwires, and trace lengths stay empty, and their preparation is
  saved. See [PCB interaction](api.md#pcb-interaction).

## Documents from a parser worker

A document that a host parses in its own worker was inspected and sealed twice, once before it was
sent and once after it arrived. Two new options leave the work to one side. Hosts that use neither of
them get the same results as before.

- `DocumentResult.createValidatedOwned(fields, { isTransferred: true })` validates the model, but
  leaves the source data open for the receiver.
- `CircuitJsonDocumentContext.prepareStructuredCloneAsync(document, { ownership: 'received' })`
  seals the source data of such a message on a single walk, in about a third of the time.

Together they save a fifth to a third of the time between a file and its board. See
[Prepared document context](api.md#prepared-document-context).

## Compatibility

- Models and drawings are the same as before. Models of a prepared document are still read-only in
  every part.
- Rows that no `CircuitJsonDocumentContext` has prepared take as long as before.
- Source data that was `received` may have any size, since its sender is the host itself.
