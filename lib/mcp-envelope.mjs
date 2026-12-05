import { VendorError, httpErrorCode, oneLine, ERROR_TEXT_LIMIT } from './util.mjs';

function mcpFailure(vendor, detail, status) {
  const message = oneLine(String(detail), ERROR_TEXT_LIMIT);
  // The hosted Exa tool wraps HTTP status inside isError tool text.
  const hostedStatus = vendor.startsWith('Exa') && /^web_(?:search|fetch)_exa error \(([45]\d\d)\):/i.exec(message);
  let code = hostedStatus ? httpErrorCode(Number(hostedStatus[1])) : 'UPSTREAM';
  if (status === -32602 || status === -32600) code = 'BAD_REQUEST';
  else if (/^(?:you(?: have|'ve) )?hit (?:the |a |your )?(?:free[- ]tier )?rate[- ]?limit\b/i.test(message)) code = 'RATE_LIMIT';
  else if (/^(?:HTTP(?: status)?[ :]+)?429\b|^(?:rate.limit|too many requests|quota exceeded)\b/i.test(message)) code = 'RATE_LIMIT';
  else if (/^(?:HTTP(?: status)?[ :]+)?(?:401|402|403)\b/i.test(message)) code = 'AUTH';
  return new VendorError(`${vendor} MCP error: ${message}`, { vendor, code });
}

function* payloads(body) {
  const trimmed = body.trimStart();
  if (trimmed.startsWith('{')) {
    yield trimmed;
    return;
  }
  let data = [];
  for (const line of body.replace(/^\uFEFF/u, '').split(/\r\n|\r|\n/u)) {
    if (!line) {
      if (data.length) yield data.join('\n');
      data = [];
    } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /u, ''));
    else if (line === 'data') data.push('');
  }
  // Hosted MCP implementations sometimes close the stream without a final blank line.
  if (data.length) yield data.join('\n');
}

/** Decode JSON or SSE tool results without splitting Unicode line separators. */
export function parseMcpEnvelope(vendor, body) {
  for (const candidate of payloads(body)) {
    let envelope;
    try {
      envelope = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (envelope?.error != null) {
      const error = envelope.error;
      throw mcpFailure(vendor, error.message ?? error.data ?? error, error.code);
    }
    const result = envelope?.result;
    if (!result || typeof result !== 'object') continue;
    const texts = Array.isArray(result.content)
      ? result.content.map(item => item?.text).filter(text => typeof text === 'string' && text.trim())
      : [];
    const text = texts[0] ?? '';
    const limited = Object.entries(result._meta ?? {}).some(
      ([key, value]) => /rate.?limit/iu.test(key) && value === true,
    );
    if (limited) throw new VendorError(`${vendor} rate-limited this client`, { vendor, code: 'RATE_LIMIT' });
    if (result.isError) throw mcpFailure(vendor, texts.join(' ') || 'tool call failed');
    if (/^(?:you(?: have|'ve)? )?hit (?:the |a |your )?rate.?limit\b|^rate.?limit.{0,30}(?:hit|exceed)/iu.test(text.trim()))
      throw new VendorError(`${vendor} rate-limited this client`, { vendor, code: 'RATE_LIMIT' });
    if (text || result.structuredContent !== undefined)
      return { text, texts, structured: result.structuredContent };
    if (Array.isArray(result.content) && result.content.every(item => item?.type === 'text'))
      throw new VendorError(`${vendor} MCP result contained no text`, { vendor, code: 'EMPTY' });
  }
  throw new VendorError(`${vendor} returned an unrecognised MCP response shape`, {
    vendor, code: 'INVALID_RESPONSE',
  });
}
