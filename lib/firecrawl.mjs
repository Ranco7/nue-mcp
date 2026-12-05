import { postForText, withDeadline, VendorError } from './util.mjs';

export async function firecrawl(path, body, config, signal) {
  const headers = config.apiKey
    ? { authorization: 'Bearer ' + config.apiKey }
    : {};
  const text = await withDeadline(
    (s) =>
      postForText(
        'https://api.firecrawl.dev/v2/' + path,
        body,
        headers,
        s,
        'Firecrawl',
      ),
    signal,
    30000,
    'Firecrawl',
  );
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (cause) {
    throw new VendorError('Firecrawl returned invalid JSON', {
      vendor: 'Firecrawl', code: 'INVALID_RESPONSE', cause,
    });
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new VendorError('Firecrawl returned an unrecognized response', {
      vendor: 'Firecrawl', code: 'INVALID_RESPONSE',
    });
  if (payload.success === false)
    throw new VendorError(payload.error || 'Firecrawl request failed', {
      vendor: 'Firecrawl', code: 'UPSTREAM',
    });
  return payload;
}

export async function firecrawlDocument(url, options, config, signal) {
  const { data, warning } = await firecrawl(
    'scrape',
    { url, ...options },
    config,
    signal,
  );
  if (!data || data.metadata?.statusCode >= 400)
    throw new VendorError(
      'Page unavailable: ' + (data?.metadata?.statusCode ?? 'missing data'),
      { vendor: 'Firecrawl', code: data ? 'UPSTREAM' : 'INVALID_RESPONSE' },
    );
  return { data, warning };
}

export async function parseSection(text, format, config, signal) {
  const html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const form = new FormData();
  form.append(
    'file',
    new Blob(
      ['<html><body><article><pre>', html, '</pre></article></body></html>'],
      { type: 'text/html' },
    ),
    'section.html',
  );
  form.append(
    'options',
    JSON.stringify({ formats: [format], onlyMainContent: false }),
  );
  const { data, warning } = await firecrawl('parse', form, config, signal);
  if (data?.json === undefined)
    throw new VendorError('No structured data returned for section');
  return {
    json: data.json,
    warning: [warning, data.warning].filter(Boolean).join(' '),
  };
}
