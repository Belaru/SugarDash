// Ville de Montréal, Adresse ponctuelle (CC BY 4.0). Source and refresh steps in README.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const rows = readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/);
if (!rows.shift().startsWith('ID_ADRESSE,TEXTE,SPECIFIQUE,ORIENTATION,LIEN,HAUTEUR,GENERIQUE,ANGLE,ADDR_DE,ADDR_A,')) {
  throw Error('Unexpected Montréal address file');
}
const streets = new Map();
const directions = { E: 'Est', O: 'Ouest', N: 'Nord', S: 'Sud' };
for (const row of rows) {
  const fields = row.split(',').map(field => field.replace(/^"|"$/g, ''));
  if (fields.length !== 14) throw Error('Unexpected CSV format');
  const [, , name, direction, link, , type, , first, last] = fields;
  if (!name) continue;
  const label = [type, link, name, directions[direction]].filter(Boolean).join(' ').replace(/' /g, "'")
    .replace(/^./u, c => c.toUpperCase());
  const numbers = streets.get(label) ?? new Set();
  // Use recorded endpoints only. Never invent numbers between them.
  for (const n of [first, last]) if (/^[1-9]\d*$/.test(n)) numbers.add(Number(n));
  if (numbers.size) streets.set(label, numbers);
}
const lines = [...streets].sort(([a], [b]) => a.localeCompare(b, 'fr-CA')).map(([label, numbers]) =>
  label + '\t' + [...numbers].sort((a,b) => a-b).map((n,i,all) => n - (all[i-1] ?? 0)).join(','));
writeFileSync(new URL('../config/montreal-streets.gz', import.meta.url), gzipSync(lines.join('\n'), {level:9}));
