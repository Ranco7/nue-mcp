export function queryTerms(query) {
  // Keep accented words intact and Han runs separate from adjacent API names.
  const words =
    query
      .toLowerCase()
      .match(/\p{Script=Han}+|(?!\p{Script=Han})[\p{L}\p{N}](?:(?!\p{Script=Han})[\p{L}\p{M}\p{N}_.-])*/gu) ?? [];
  const stop = new Set([
    'the',
    'of',
    'for',
    'and',
    'in',
    'what',
    'is',
    'a',
    'to',
    'on',
    'an',
    'how',
    'with',
  ]);
  return [
    ...new Set(
      words
        .filter((w) => !stop.has(w))
        .flatMap((word) =>
          /\p{Script=Han}/u.test(word) && word.length > 2
            ? Array.from({ length: word.length - 1 }, (_, i) =>
                word.slice(i, i + 2),
              )
            : [word],
        ),
    ),
  ];
}
