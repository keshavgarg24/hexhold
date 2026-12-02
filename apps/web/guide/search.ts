// A small search over the guide's topics: word prefixes, forgiving of one typo, titles ranked first.
export interface Doc {
  id: string;
  title: string;
  chapter: string;
  also: string;
  text: string;
}

export interface Hit {
  doc: Doc;
  score: number;
  /** The words that matched, for highlighting. */
  words: string[];
}

export const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export const wordsOf = (value: string) => fold(value).match(/[\p{L}\p{N}]+/gu) ?? [];
const IGNORED = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'in',
  'is',
  'it',
  'do',
  'i',
  'how',
  'can',
  'my',
  'what',
  'and',
  'or',
  'on',
  'for',
]);

/** True when two words differ by at most one insertion, removal, change or swap. */
export function oneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const gap = a.length - b.length;
  if (Math.abs(gap) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (gap === 0) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  const [long, short] = gap > 0 ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

/** Folds simple plurals and endings, so "rooms" finds "room" and "muting" finds "mute". */
const stem = (word: string) => word.replace(/(?<=\w{3})(ing|es|ed|s)$/, '').replace(/(?<=\w{3})e$/, '');

interface Indexed {
  doc: Doc;
  title: string[];
  also: string[];
  body: Map<string, number>;
  all: string;
}

export function buildIndex(docs: Doc[]) {
  const indexed: Indexed[] = docs.map((doc) => {
    const body = new Map<string, number>();
    for (const word of wordsOf(doc.text)) body.set(word, (body.get(word) ?? 0) + 1);
    return {
      doc,
      title: wordsOf(`${doc.title} ${doc.chapter}`),
      also: wordsOf(doc.also),
      body,
      all: wordsOf(`${doc.title} ${doc.also} ${doc.text}`).join(' '),
    };
  });
  const vocabulary = [...new Set(indexed.flatMap((d) => [...d.title, ...d.also, ...d.body.keys()]))];

  /** The words in the guide a typed word could mean, best first. */
  const expand = (typed: string, last: boolean): Map<string, number> => {
    const found = new Map<string, number>();
    for (const word of vocabulary) {
      if (word === typed) found.set(word, 1);
      else if (stem(word) === stem(typed)) found.set(word, 0.85);
      else if ((last || typed.length >= 3) && word.startsWith(typed)) found.set(word, 0.7);
    }
    if (!found.size && typed.length >= 4) {
      for (const word of vocabulary)
        if (oneEdit(word, typed) || oneEdit(stem(word), stem(typed))) found.set(word, 0.5);
    }
    return found;
  };

  return (query: string, limit = 12): Hit[] => {
    const typed = wordsOf(query);
    if (!typed.length) return [];
    const meaningful = typed.filter((w) => !IGNORED.has(w));
    const terms = (meaningful.length ? meaningful : typed).map((w, i, list) =>
      expand(w, i === list.length - 1),
    );
    const phrase = typed.join(' ');
    const hits: Hit[] = [];
    for (const item of indexed) {
      let score = 0;
      let matched = 0;
      const words = new Set<string>();
      for (const term of terms) {
        let best = 0;
        for (const [word, quality] of term) {
          const points =
            (item.title.includes(word) ? 12 : 0) +
            (item.also.includes(word) ? 6 : 0) +
            Math.min(4, item.body.get(word) ?? 0);
          if (points) words.add(word);
          best = Math.max(best, points * quality);
        }
        if (best) matched++;
        score += best;
      }
      if (!matched) continue;
      // A topic holding every word beats one that repeats a single word often.
      score *= (matched / terms.length) ** 3;
      if (typed.length > 1 && item.all.includes(phrase)) score += 10;
      hits.push({ doc: item.doc, score, words: [...words] });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  };
}
