import { z } from 'zod';
import { findPassages } from './passages.mjs';

const escape = text => text.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const pointer = text => text.replace(/~/g, '~0').replace(/\//g, '~1');

// The fallback extracts values on the page. It never guesses a missing value
// from the requested property name or treats an entire passage as a scalar fact.
function literal(text, schema) {
  if (schema.type === 'string') return text;
  if (schema.type === 'array' && schema.items?.type === 'string' && !text.startsWith('['))
    return text.split(/\s*[,，;；]\s*/u).filter(Boolean);
  try { return JSON.parse(text); } catch { return undefined; }
}

function labels(schema) {
  return Object.entries(schema.properties ?? {}).flatMap(([key, definition]) => {
    if (!key || !definition || typeof definition !== 'object') return [];
    const words = key.replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[\s_-]+/u);
    const names = [words.map(escape).join('[ _-]*')];
    if (typeof definition.title === 'string' && definition.title.trim()) names.push(escape(definition.title.trim()));
    return [{key, definition, pattern: names.join('|')}];
  });
}

export function schemaCheck(schema) {
  try {
    const checker = z.fromJSONSchema(schema);
    return value => checker.safeParse(value).success;
  } catch {
    // A schema dialect unsupported by the local reader must stay unresolved.
    return () => false;
  }
}

export function localExtractor(args) {
  const schema = args.schema;
  if (!schema) return text => {
    const passages = findPassages(text, args.prompt, true).map(hit => hit.text);
    return {
      json: {fields: {passages}, evidence: passages.map((quote, i) => ({path:'/passages/' + i, quote}))},
      matched: passages.length > 0,
    };
  };

  const check = schemaCheck(schema);
  const specs = labels(schema).map(field => ({...field, accepts:schemaCheck(field.definition)}));
  const patterns = specs.map(x => '(?:' + x.pattern + ')');
  const boundary = patterns.length ? new RegExp('(?:^|[\\s|])(?:\\*\\*)?(' + patterns.join('|') +
    ')(?:\\*\\*)?\\s*[:：]\\s*(?:\\*\\*)?', 'giu') : undefined;
  const matchers = specs.map(x => new RegExp('^(?:' + x.pattern + ')$', 'iu'));

  return text => {
    // Also handle a JSON response or a fenced JSON example with nested objects.
    const candidates = [text.trim(), ...Array.from(text.matchAll(/(?:^|\n)\x60{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\n\x60{3}/gi), m => m[1].trim())];
    for (const quote of candidates) {
      if (!/^[{[]/.test(quote)) continue;
      let value;
      try { value = JSON.parse(quote); } catch { continue; }
      if (check(value)) return {json:{fields:value, evidence:[{path:'', quote}]}, matched:true};
    }

    const fields = Object.create(null), evidence = [];
    if (boundary) for (const line of text.split(/\r?\n/)) {
      const matches = [...line.matchAll(boundary)];
      for (const [i, match] of matches.entries()) {
        const {key, definition, accepts} = specs[matchers.findIndex(pattern => pattern.test(match[1]))];
        if (Object.hasOwn(fields, key)) continue;
        const raw = line.slice(match.index + match[0].length, matches[i + 1]?.index).trim().replace(/^\*\*|\*\*$/g, '').trim();
        if (!raw || raw.length > 2000) continue;
        const value = literal(raw, definition);
        if (value === undefined || !accepts(value)) continue;
        fields[key] = value;
        const path='/'+pointer(key), quote=line.slice(match.index,matches[i+1]?.index).trim();
        if(Array.isArray(value)&&value.every(item=>typeof item==='string'||typeof item==='number'||typeof item==='boolean'))
          value.forEach((_,i)=>evidence.push({path:path+'/'+i,quote}));
        else evidence.push({path,quote});
      }
    }
    return {json:{fields, evidence}, matched:evidence.length > 0};
  };
}
