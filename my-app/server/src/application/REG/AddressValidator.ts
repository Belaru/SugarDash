import { localSuggestions, streetKey } from './StreetSuggestions.js';
import { z } from 'zod';

const normalize = (value: string) => value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function inDeliveryArea(city: string, country: string) {
  return normalize(city) === 'montreal' && ['canada', 'ca'].includes(normalize(country));
}

const responseSchema = z.object({
  results: z.array(z.object({
    city: z.string().nullish(),
    country_code: z.string().nullish(),
    housenumber: z.string().nullish(),
    street: z.string().nullish(),
    result_type: z.string(),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    postcode: z.string().nullish(),
    rank: z.object({
      confidence: z.number().optional(),
      confidence_building_level: z.number().optional(),
      match_type: z.string().optional(),
    }).optional(),
  })),
});

export class AddressValidationError extends Error {
  constructor(message: string, readonly status = 422) {
    super(message);
  }
}

interface DeliveryDetails {
  deliveryAddress: string;
  city: string;
  country: string;
  latitude?: number | null;
  longitude?: number | null;
}

function splitAddress(address: string) {
  const prefix = /^\d+[a-z]?\s*-\s*(?=\d)/i.exec(address)?.[0] ?? '';
  const suffix = /(?:\s*,\s*|\s+)(?:apt\.?|app\.?|unit|suite|#)\s*[\da-z-]+$/i.exec(address)?.[0] ?? '';
  const civic = address.slice(prefix.length, address.length - suffix.length).trim();
  return { prefix, suffix, civic };
}

async function lookup(endpoint: 'search' | 'autocomplete', query: Record<string, string>,
  request: typeof fetch, key?: string) {
  if (!key?.trim()) {
    throw new AddressValidationError('Address search needs a Geoapify API key on the server.', 503);
  }
  const params = new URLSearchParams({ ...query, filter: 'countrycode:ca', format: 'json', apiKey: key.trim() });
  try {
    const response = await request('https://api.geoapify.com/v1/geocode/' + endpoint + '?' + params, {
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error();
    const { results } = responseSchema.parse(await response.json());
    return results.filter(r => inDeliveryArea(r.city ?? '', r.country_code ?? ''));
  } catch {
    // Never expose a provider URL containing the key or a customer's address.
    throw new AddressValidationError('Address verification is temporarily unavailable. Try again later.', 503);
  }
}

export async function suggestAddresses(input: string, request = fetch, key = process.env.GEOAPIFY_API_KEY) {
  const { prefix, suffix, civic } = splitAddress(input.trim());
  if (input.length > 200 || civic.length < 3) return [];
  const number = /^(\d+[a-z]?)\b/i.exec(civic)?.[1] ?? '';
  const street = civic.slice(number.length).replace(/^[,\s]+/, '');
  if (!number && !/\p{L}/u.test(street)) return [];
  const local = localSuggestions(number, street);
  const option = (name: string, postcode = '') => ({
    deliveryAddress: prefix + (number ? number + ' ' : '') + name + suffix,
    city: 'Montréal', country: 'Canada', postcode,
  });
  const choices = local.map(name => option(name));
  if (choices.length || !street || !number) return choices;

  // Try the provider for new buildings and alternate street spellings.
  const results = await lookup('autocomplete', {
    text: civic + ', Montréal', bias: 'proximity:-73.5673,45.5017', limit: '15',
  }, request, key);
  const seen = new Set<string>();
  for (const result of results) {
    if (!result.street || result.housenumber?.toLowerCase() !== number.toLowerCase()
      || !['building', 'amenity'].includes(result.result_type)) continue;
    const name = streetKey(result.street);
    if (seen.has(name) || !(' ' + name).includes(' ' + streetKey(street))) continue;
    seen.add(name);
    choices.push(option(result.street, result.postcode ?? ''));
    if (choices.length === 5) break;
  }
  return choices;
}

export async function validateAddress(details: DeliveryDetails, request = fetch, key = process.env.GEOAPIFY_API_KEY) {
  if (!inDeliveryArea(details.city, details.country)) {
    throw new AddressValidationError('Delivery is currently available only in Montréal, Canada.');
  }

  // Keep unit numbers in the saved address, but send only the civic address.
  const address = details.deliveryAddress.trim();
  const { civic } = splitAddress(address);
  const parts = /^(\d+[a-z]?)\s*,?\s+(.+)$/i.exec(civic);
  if (!parts || !/\p{L}/u.test(parts[2]) || address.length > 200) {
    throw new AddressValidationError('Enter a building number and street, for example 1455 Boulevard De Maisonneuve Ouest.');
  }
  const results = await lookup('search', {
    housenumber: parts[1], street: parts[2], city: 'Montréal', state: 'Québec', limit: '3',
  }, request, key);

  const matches = results.filter(r =>
    r.housenumber?.toLowerCase() === parts[1].toLowerCase() && r.street &&
    ['building', 'amenity'].includes(r.result_type) &&
    (['full_match', 'match_by_building'].includes(r.rank?.match_type ?? '') ||
      (r.rank?.match_type === 'inner_part' && r.rank.confidence_building_level === 1 &&
        streetKey(r.street) === streetKey(parts[2]))) &&
    (r.rank?.confidence ?? 0) >= 0.9 && (r.rank?.confidence_building_level ?? 1) >= 0.9
  );
  if (matches.length !== 1) {
    throw new AddressValidationError('Could not confirm a unique Montréal building. Check the number, street and direction (Est or Ouest).');
  }

  const { lat, lon } = matches[0];
  const { latitude, longitude } = details;
  if (latitude != null && longitude != null) {
    // Allow entrance adjustments within 150 metres at Montréal's latitude.
    if (Math.hypot((latitude - lat) * 111_000, (longitude - lon) * 78_000) > 150) {
      throw new AddressValidationError('The delivery pin is too far from this address. Move it closer or use the automatic pin.');
    }
    return { latitude, longitude };
  }
  return { latitude: lat, longitude: lon };
}
