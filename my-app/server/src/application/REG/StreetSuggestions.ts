import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export const streetKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[-'’.,\s]+/g, ' ').trim()
  .replace(/\b(?:blvd|boul)\b/g, 'boulevard').replace(/\bav\b/g, 'avenue')
  .replace(/\b(?:west|w|o)$/g, 'ouest').replace(/\b(?:east|e)$/g, 'est')
  .replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint')
  .replace(/^(.+) (boulevard|rue|avenue)( (?:ouest|est))?$/, '$2 $1$3');

// The file stores differences between successive civic numbers on each street.
const streets = gunzipSync(readFileSync(new URL('../../../config/montreal-streets.gz', import.meta.url)))
  .toString('utf8').split('\n').map(line => {
    const [street, deltas] = line.split('\t');
    let number = 0;
    const numbers = new Set(deltas.split(',').map(delta => number += Number(delta)));
    return { street, key: ' ' + streetKey(street), numbers };
  }).sort((a, b) => b.numbers.size - a.numbers.size);

export function localSuggestions(number: string, street: string) {
  const query = ' ' + streetKey(street);
  const matches: string[] = [];
  for (const entry of streets) {
    if (number && !entry.numbers.has(Number(number))) continue;
    if (!entry.key.includes(query)) continue;
    matches.push(entry.street);
    if (matches.length === 5) break;
  }
  return matches;
}
