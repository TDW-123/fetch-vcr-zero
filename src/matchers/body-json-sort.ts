import { bodyHashMatcher } from './body-hash.js';
import type { RequestMatcher } from './types.js';

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, sortKeys(record[key])]));
  }
  // Do not collapse distinct large IDs or serialize an overflowing number as null.
  if (typeof value === 'number' && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))) {
    throw new RangeError('JSON number cannot be represented safely');
  }
  return value;
}

export const bodyJsonSortMatcher: RequestMatcher = {
  name: 'body-json-sort',
  normalizeBody(body) {
    try {
      return JSON.stringify(sortKeys(JSON.parse(body)));
    } catch {
      return body;
    }
  },
  keyPart: bodyHashMatcher.keyPart,
};
