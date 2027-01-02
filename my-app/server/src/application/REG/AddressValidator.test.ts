import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateAddress, suggestAddresses } from './AddressValidator.js';

const address = { deliveryAddress: '1455 De Maisonneuve Blvd W, Apt 4', city: 'Montreal', country: 'Canada' };
const building = {
  city: 'Montréal', country_code: 'ca', housenumber: '1455', street: 'Boulevard De Maisonneuve Ouest',
  result_type: 'building', lat: 45.497, lon: -73.578,
  rank: { confidence: 1, confidence_building_level: 1, match_type: 'full_match' },
};
const lookup = (...results: unknown[]): typeof fetch => async () => Response.json({ results });

test('partial civic numbers and street names show five distinct choices before verification', async () => {
  for (const prefix of ['1455', '1455 de', 'sher']) {
    const choices = await suggestAddresses(prefix, lookup(), '');
    assert.equal(new Set(choices.map(c => c.deliveryAddress)).size, 5);
    assert.ok(choices.every(c => c.city === 'Montréal'));
  }
  const choices = await suggestAddresses('4-1455 De Mai', lookup(), '');
  assert.deepEqual(choices.map(c => c.deliveryAddress).sort(), [
    '4-1455 Boulevard De Maisonneuve Est', '4-1455 Boulevard De Maisonneuve Ouest',
  ]);
});

test('autocomplete returns distinct Montréal buildings, preserving the unit locally', async () => {
  const matches = await suggestAddresses('4-1455A De Mai', async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, '/v1/geocode/autocomplete');
    assert.equal(url.searchParams.get('text'), '1455A De Mai, Montréal');
    assert.equal(url.searchParams.get('filter'), 'countrycode:ca');
    const numbered = { ...building, housenumber: '1455A' };
    return Response.json({ results: [
      numbered, numbered, { ...building, city: 'Laval' }, { ...building, housenumber: '1456' },
      { ...building, result_type: 'street' }, { ...numbered, street: 'Boulevard De Maisonneuve Est' },
    ] });
  }, 'mock');
  assert.deepEqual(matches.map(m => m.deliveryAddress), [
    '4-1455A Boulevard De Maisonneuve Ouest', '4-1455A Boulevard De Maisonneuve Est',
  ]);
  const pin = await validateAddress(matches[0], lookup({ ...building, housenumber: "1455A" }), 'mock');
  assert.equal(pin.latitude, building.lat);
});

test('autocomplete skips incomplete numbers and oversized searches', async () => {
  for (const query of ['1', '14', 'a'.repeat(201)]) {
    assert.deepEqual(await suggestAddresses(query, lookup(building), ''), []);
  }
});

test('returns the building pin and omits the apartment from the lookup', async () => {
  let url = '';
  const pin = await validateAddress(address, async input => {
    url = String(input);
    return Response.json({ results: [building] });
  }, 'mock');
  assert.equal(new URL(url).searchParams.get('street'), 'De Maisonneuve Blvd W');
  assert.deepEqual(pin, { latitude: building.lat, longitude: building.lon });
});

test('invalid civic numbers and locations never call the provider', async () => {
  const noRequest: typeof fetch = async () => { throw Error('unexpected request'); };
  for (const change of [{ city: 'Toronto' }, { country: 'USA' }, { deliveryAddress: 'Main Street' }]) {
    await assert.rejects(validateAddress({ ...address, ...change }, noRequest, 'mock'), { status: 422 });
  }
});

test('rejects ambiguous, partial, out-of-area and low-confidence results', async () => {
  for (const results of [[], [building, building], [{ ...building, city: 'Laval' }],
    [{ ...building, housenumber: '1456' }], [{ ...building, result_type: 'street' }],
    [{ ...building, rank: { ...building.rank, confidence: 0.7 } }]]) {
    await assert.rejects(validateAddress(address, lookup(...results), 'mock'), { status: 422 });
  }
});

test('allows nearby entrances and rejects a distant pin', async () => {
  const pin = { latitude: 45.4971, longitude: -73.578 };
  assert.deepEqual(await validateAddress({ ...address, ...pin }, lookup(building), 'mock'), pin);
  await assert.rejects(validateAddress({ ...address, ...pin, latitude: 45.6 }, lookup(building), 'mock'), { status: 422 });
});

test('missing credentials and service failures do not accept or leak addresses', async () => {
  await assert.rejects(validateAddress(address, lookup(building), ''), { status: 503 });
  await assert.rejects(validateAddress(address, async url => { throw Error(String(url)); }, 'secret'),
    { status: 503, message: 'Address verification is temporarily unavailable. Try again later.' });
});
