import { bodyHashMatcher, hashBody } from './body-hash.js';
import { bodyJsonSortMatcher } from './body-json-sort.js';
import { headerFilterMatcher } from './header-filter.js';
import { redactHeaders } from './redactor.js';
import type { RequestMatcher } from './types.js';
import { urlMethodMatcher } from './url-method.js';

export function createDefaultMatchers(): RequestMatcher[] {
  return [urlMethodMatcher, headerFilterMatcher, bodyHashMatcher];
}

export { bodyHashMatcher, bodyJsonSortMatcher, hashBody, headerFilterMatcher, redactHeaders, urlMethodMatcher };
export type { CassetteEntry, CassetteFile, RecordedRequest, RecordedResponse, RequestMatcher } from './types.js';
