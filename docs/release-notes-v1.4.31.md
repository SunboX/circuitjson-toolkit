# circuitjson-toolkit 1.4.31

Pages take boards over from a parser worker without standing still, and browsers paint them faster.

## Documents from a parser worker

- `CircuitJsonDocumentContext.prepareStructuredCloneAsync(document, { ownership: 'received' })` now
  seals the model on the same walk as the source data. Its sender has validated the elements, so they
  are not validated again, and `statistics.validationPasses` is 0. The work pauses after every slice,
  so the page keeps answering.
- A model with values that no validated model can have still gets the complete validation, which
  reports them.
- Rows that lose an alias while a model is prepared are replaced by new ones. Rows with a deleted
  field are several times slower to read.

## Drawings

- The texts of a copper group follow its shapes, so lines of the same side no longer cover letters.
  Browsers also paint shapes much slower in a new size when they follow many texts.

## Compatibility

- Models are the same as in 1.4.30. In drawings only the place of the texts in their group is new.
- A model that a program prepares in place may hold new rows, so read them from the returned model.
