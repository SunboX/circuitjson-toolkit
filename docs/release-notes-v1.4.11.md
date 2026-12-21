# circuitjson-toolkit 1.4.11

Documents with large native extensions open faster. Adopting such a graph took
longer than reading the file behind it, because every property was inspected
several times and a plan with one entry for each of them was kept until the
whole graph was complete. A host pays for the adoption twice, once in the
worker that parses and once on the page that receives the result.

Document shapes, validation rules, and the limits for a whole extension are
unchanged.

## One look at every property

- The uninterrupted adoption behind `DocumentResult.createValidatedOwned()` and
  `prepareStructuredClone()` reads every property exactly once. The graph is
  validated completely before anything in it is replaced, protected, or frozen.
- The cooperative adoption behind `prepareStructuredCloneAsync()` locks records
  one pause after their completion instead of all at the end. Only the records
  of one slice are kept for the comparison.
- An extension with 4.6 million properties is adopted in about 0.3 instead of
  1.6 seconds, with 50 instead of 640 MB of additional memory. The cooperative
  adoption of the same extension needs half as many pauses.
- The validation of the model remembers and locks its containers with less work
  for each of them. Points and other small records are the most frequent ones.

## Records of any width

`prepareStructuredCloneAsync()` rejected documents whose extensions contain a
record with more than 16,384 properties, such as an index with one entry for
every object of a large sheet. Such a document passed the worker and failed on
the page. Wide records are divided into slices now. The limits of 8,000,000
items and 128 MiB for the whole extension stay in place.

## Documents that are rebuilt

- A document that takes over parts of an adopted extension keeps them as they
  are. They used to be copied item by item. An object that stands in several
  places is still one object afterwards, which consumers rely on when they look
  up related records.
- Kept parts count toward the limits. Those with 1,024 items or more are not
  even looked at again.
- Frozen or sealed containers that hold something to normalize are adopted as
  copies, as before.
- Binary values below frozen or sealed containers are accepted, also those that
  an earlier adoption protects. Until now they made the whole document fail.

## Verification

- Contract tests cover the number of property reads, rebuilt documents with
  shared objects and cycles, closed containers, protected binary values, the
  limits, rejected graphs, the size of the slices, records that change in a
  pause, the time at which records are locked, and the lock of a model down to
  its smallest container. The cooperative adoption has to agree with the
  uninterrupted one in every result and failure.
- The complete package suite, formatting check, packed-entrypoint checks, and
  npm dry-run gate the release.
