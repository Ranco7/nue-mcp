// A small, offset-preserving subset of CommonMark for top-level source excerpts.
export function fences(text) {
  const spans = [];
  let open;
  const marks = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm;
  for (const m of text.matchAll(marks)) {
    const [line, run, tail] = m;
    if (open) {
      if (run[0] === open.char && run.length >= open.width && !tail.trim()) {
        spans.push({
          start: open.start,
          end: m.index + line.length,
          body: text.slice(open.body, m.index),
        });
        open = undefined;
      }
    } else if (!(run[0] === '`' && tail.includes('`'))) {
      const newline = text.indexOf('\n', m.index + line.length);
      open = {
        start: m.index,
        char: run[0],
        width: run.length,
        body: newline < 0 ? text.length : newline + 1,
      };
    }
  }
  return spans;
}
const generic = new Set([
  'with',
  'from',
  'what',
  'find',
  'does',
  'where',
  'original',
  'using',
  'official',
  'page',
  'documentation',
  'docs',
  'the',
  'and',
  'for',
  'sur',
  'que',
  'die',
  'und',
  'von',
  'des',
  'les',
  'der',
  'use',
  'how',
  'example',
  'code',
  'python',
  'github',
]);
export function codeTerms(query) {
  return [...new Set(query.toLowerCase().match(/[a-z][a-z\d_]{1,}/g) ?? [])]
    .filter((t) => !generic.has(t))
    .slice(0, 32);
}
// Select complete examples only when the code itself supports the query.
export function bestExample(spans, terms, seen, wantsExample = false) {
  let best,
    score = 0;
  for (const span of spans) {
    if (span.end - span.start > 2800 || !span.body.trim()) continue;
    const body = span.body.toLowerCase();
    const hits = terms.filter((term) => body.includes(term));
    if (!hits.length && !wantsExample) continue;
    const key = span.body.replace(/\r\n/g, '\n').trimEnd();
    const value =
      Number(wantsExample) +
      hits.reduce((sum, t) => sum + Math.min(12, t.length), 0) +
      (body.includes('\n    ') ? 1 : 0) -
      (seen.has(key) ? 20 : 0);
    if (value > score) {
      best = { ...span, key };
      score = value;
    }
  }
  return best;
}
// Locate an excerpt selected from whitespace-normalized prose in the unmodified source text.
export function rawAnchor(text, snippet) {
  const direct = text.indexOf(snippet);
  if (direct >= 0) return direct;
  const index = text.replace(/\s+/gu, ' ').indexOf(snippet.replace(/…$/u, ''));
  if (index <= 0) return 0;
  let flat = 0;
  for (const m of text.matchAll(/\s+|\S+/gu)) {
    const space = /^\s/u.test(m[0]),
      width = space ? 1 : m[0].length;
    if (flat + width > index) return m.index + (space ? 0 : index - flat);
    flat += width;
  }
  return 0;
}
export function exampleExcerpt(text, span, limit, terms, spans) {
  // A second related example often answers the other half of an API comparison.
  // Extend the same source window, never splice statements together.
  const keys = new Set([span.key]);
  const nearby = spans.filter(
    (p) =>
      p.end > span.start - limit &&
      p.start < span.end + limit &&
      p.start !== span.start &&
      terms.some((term) => p.body.toLowerCase().includes(term)),
  );
  nearby.sort(
    (a, b) =>
      Math.max(a.start - span.end, span.start - a.end) -
      Math.max(b.start - span.end, span.start - b.end),
  );
  for (const p of nearby) {
    const key = p.body.replace(/\r\n/g, '\n').trimEnd();
    const start = Math.min(p.start, span.start),
      end = Math.max(p.end, span.end);
    if (!keys.has(key) && end - start <= limit) {
      span = { ...span, start, end };
      keys.add(key);
    }
    if (keys.size >= 3) break;
  }
  // Quote only complete neighbouring prose lines, plus the exact source fence including indentation.
  const available = limit - (span.end - span.start);
  const before = text
    .slice(Math.max(0, span.start - Math.min(260, available)), span.start)
    .split(/\r?\n/);
  if (span.start > available || span.start > 260) before.shift();
  let context = before.slice(-3).join('\n');
  if (/(?:`{3,}|~{3,})/.test(context)) context = '';
  // Use offsets into the source even for CRLF. Never manufacture an example or its delimiters.
  const start =
    context && text.slice(span.start - context.length, span.start) === context
      ? span.start - context.length
      : span.start;
  let end = span.end;
  const window = text.slice(end, start + limit);
  const following = /^(?:\r?\n){1,2}[^\r\n]+/u.exec(window)?.[0] ?? '';
  if (
    following &&
    !/`{3,}|~{3,}/u.test(following) &&
    (end + following.length === text.length ||
      /[\r\n]/u.test(text[end + following.length] ?? '') ||
      /[.!?。！？]$/u.test(following))
  )
    end += following.length;
  return text.slice(start, end);
}

export function redundant(text, previous) {
  const compact = (s) => s.toLowerCase().replace(/\s+/gu, ' ').trim();
  const candidate = compact(text);
  if (!candidate) return true;
  const grams = (s) => {
    const units = s.match(/[\p{Script=Han}]|[\p{L}\p{N}_]+/gu) ?? [];
    return new Set(
      units.slice(3).map((_, i) => units.slice(i, i + 4).join(' ')),
    );
  };
  const a = grams(candidate);
  return previous.some((raw) => {
    const b = compact(raw);
    if (
      b.includes(candidate) ||
      (candidate.includes(b) && b.length >= candidate.length * 0.8)
    )
      return true;
    if (a.size < 6) return false;
    const other = grams(b);
    let shared = 0;
    for (const token of a) if (other.has(token)) shared++;
    return shared / a.size >= 0.8;
  });
}
// Candidates are already in one document-identity cluster. Each excerpt keeps its own citation.
function evidenceTerms(text) {
  const words = text.toLowerCase().match(/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]+|[\p{L}\p{N}_]+/gu) ?? [];
  const terms = words.flatMap(word => {
    if (!/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(word)) return [word];
    const chars = Array.from(word);
    return chars.slice(1).map((ch, i) => chars[i] + ch);
  });
  return [...new Set(terms.filter(t => t.length > 1 && !generic.has(t)))].slice(0, 64);
}

export function complementaryEvidence(candidates, primary, query) {
  const selected = [],
    seenProviders = new Set([primary.key]),
    seen = [primary.text];
  const terms = evidenceTerms(query), anchors = evidenceTerms(primary.text).filter(t => t.length > 3);
  for (const { key, url, text } of candidates) {
    if (seenProviders.has(key) || !text) continue;
    const scope = text.slice(0, 24000);
    const example = bestExample(fences(scope), terms, new Set());
    const parts = scope.split(/(?:\r?\n){2,}/u);
    const excerpts = parts
      .filter((p) => !p.includes('```') && !p.includes('~~~'))
      .map((p) => p.slice(0, 600).replace(/[\uD800-\uDBFF]$/u, '').trimEnd());
    if (example && example.end - example.start <= 600)
      excerpts.unshift(scope.slice(example.start, example.end));
    let best,
      score = -1;
    for (const quote of excerpts.slice(0, 48)) {
      if (quote.trim().length < 28) continue;
      const lower = quote.toLowerCase(),
        hits = terms.filter((t) => lower.includes(t)).length;
      if (/accept (?:all )?cookies|cookie (?:policy|preferences)|subscribe to (?:our|the) newsletter|隐私政策|接受所有 Cookie/iu.test(quote)) continue;
      if (!hits && anchors.filter(t => lower.includes(t)).length < 2) continue;
      const value = hits + Math.min(200, quote.length) / 1000;
      if (value > score && !redundant(quote, seen)) {
        best = quote;
        score = value;
      }
    }
    if (!best) continue;
    selected.push({ provider: key, url, text: best });
    seenProviders.add(key);
    seen.push(best);
    if (selected.length === 2) break;
  }
  return selected;
}

// Add whole source examples without joining nonadjacent code statements into one fence.
export function supplementExamples(raw, primary, anchor, terms, limit, seen, spans = fences(raw)) {
  const omission = '\n\n[…]\n\n';
  if (!terms.length || primary.length + omission.length + 8 >= limit) return primary;
  const start = raw.lastIndexOf(primary, anchor.start);
  if (start < 0 || start + primary.length < anchor.end) return primary;
  const end = start + primary.length;
  const excerpts = [{ start, text: primary }];
  const candidates = [];
  for (const span of spans) {
    if (span.start < end && span.end > start) continue;
    const text = raw.slice(span.start, span.end);
    const key = span.body.replace(/\r\n/g, '\n').trimEnd();
    if (text.length + primary.length + omission.length > limit || seen.has(key) || primary.includes(text)) continue;
    const code = span.body.toLowerCase();
    const hits = terms.filter(t => code.includes(t));
    if (hits.length) candidates.push({start:span.start,text,key,score:hits.reduce((n,t)=>n+Math.min(12,t.length),0)});
  }
  candidates.sort((a,b)=>b.score-a.score || Math.abs(a.start-start)-Math.abs(b.start-start));
  let remaining = limit - primary.length;
  for (const candidate of candidates) {
    if (seen.has(candidate.key) || candidate.text.length + omission.length > remaining) continue;
    excerpts.push(candidate);
    seen.add(candidate.key);
    remaining -= candidate.text.length + omission.length;
    if (excerpts.length === 3) break;
  }
  return excerpts.sort((a,b)=>a.start-b.start).map(e=>e.text).join(omission);
}
