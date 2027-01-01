import test from 'node:test';
import assert from 'node:assert/strict';
import { courierPosition } from '../src/components/tripMotion.ts';

const from = { latitude: 45, longitude: -74 };
const to = { latitude: 46, longitude: -73 };

test('pickup and delivery use their own clocks', () => {
  const half = { latitude: 45.5, longitude: -73.5, progress: 0.5 };
  assert.deepEqual(courierPosition(from, to, 30_000, false), half);
  assert.deepEqual(courierPosition(from, to, 60_000, true), half);
});

test('motion stays on the leg even after a long delay', () => {
  assert.deepEqual(courierPosition(from, to, -10, false), { ...from, progress: 0 });
  assert.deepEqual(courierPosition(from, to, 300_000, true), { ...to, progress: 1 });
});
