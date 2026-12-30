import { extractCountrySlug, ISO_TO_COUNTRY_NAME } from '../shared/isoCountries';
import { canonicalizeOriginString } from '../shared/originNormalization';

/**
 * Normalizes common country and city aliases to canonical forms via shared/originNormalization.ts
 * and the global 249-country ISO-3166-1 registry.
 * Used for cache collision checking during manual overrides.
 */
export const normalizeCountry = (input: string): string => {
  if (!input) return '';
  const canonical = canonicalizeOriginString(input);
  if (canonical) return canonical;

  const iso = extractCountrySlug(input);
  if (iso !== 'global' && ISO_TO_COUNTRY_NAME[iso]) {
    return ISO_TO_COUNTRY_NAME[iso];
  }

  return input
    .trim()
    .toLowerCase()
    .split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};
