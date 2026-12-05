import { VendorError, oneLine } from './util.mjs';

/** Validate and normalize a URL the model asked us to fetch. */
export function normalizeUrl(raw, publicOnly = false) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed.length === 0) {
    throw new VendorError('URL must not be empty', { code: 'BAD_REQUEST', failover: false });
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new VendorError(`Not a valid URL: ${oneLine(trimmed, 200)}`, {
      code: 'BAD_REQUEST',
      failover: false,
    });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new VendorError(`Only http(s) URLs can be fetched, got ${parsed.protocol}`, {
      code: 'BAD_REQUEST',
      failover: false,
    });
  }
  if (publicOnly) {
    const host = parsed.hostname.toLowerCase().replace(/\.$/u, '');
    if (parsed.username || parsed.password || !host.includes('.') || host.includes(':') ||
        /^\d+(?:\.\d+){3}$/u.test(host) || /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid)$/u.test(host)) {
      throw new VendorError('Only public DNS hostnames are allowed', { code: 'BLOCKED_TARGET', failover: false });
    }
  }
  return parsed.toString();
}
