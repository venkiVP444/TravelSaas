import { PlaceSuggestion } from '../models/models';

export function extractOriginCity(origin?: string | null): string {
  return (origin || '').split(',')[0].trim();
}

export function isPlaceInsideOrigin(
  place: PlaceSuggestion | string | null | undefined,
  origin?: string | null
): boolean {
  const originCity = extractOriginCity(origin).toLowerCase();
  if (!originCity) return true;
  if (!place) return true;

  const haystack =
    typeof place === 'string'
      ? place.toLowerCase()
      : `${place.placeName || ''} ${place.formattedAddress || ''}`.toLowerCase();

  if (!haystack.trim()) return true;
  return haystack.includes(originCity);
}
