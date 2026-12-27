// Préchargé par test/pdf.py : retire ce que Chromium 83 ne connaît pas encore
for (const [o, l] of [[Array.prototype, ['at', 'findLast', 'findLastIndex', 'toSorted', 'toReversed', 'with']], [String.prototype, ['at', 'replaceAll', 'isWellFormed', 'toWellFormed']],
  [Object.getPrototypeOf(Uint8Array.prototype), ['at', 'findLast', 'toSorted']], [Object, ['hasOwn', 'groupBy']], [Promise, ['any', 'withResolvers', 'try']], [globalThis, ['structuredClone', 'WeakRef', 'AggregateError']]]) for (const k of l) delete o[k];
