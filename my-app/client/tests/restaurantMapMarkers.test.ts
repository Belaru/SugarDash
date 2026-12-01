import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getCourierMapMarkers } from '../src/components/courierMapMarkers.ts';
import { getOpenRestaurantMarkers } from '../src/components/restaurantMapMarkers.ts';
import { getRestaurantStaffMapMarkers } from '../src/components/restaurantStaffMapMarkers.ts';

describe('getOpenRestaurantMarkers', () => {
  it('includes only open restaurants with valid coordinates', () => {
    const markers = getOpenRestaurantMarkers([
      { restaurantId: 1, restaurantName: 'Open bakery', status: 'open', latitude: 45.5, longitude: -73.6 },
      { restaurantId: 2, restaurantName: 'Paused cafe', status: 'paused', latitude: 45.6, longitude: -73.7 },
      { restaurantId: 3, restaurantName: 'Closed diner', status: 'closed', latitude: 45.7, longitude: -73.8 },
      { restaurantId: 4, restaurantName: 'Invalid location', status: 'open', latitude: 91, longitude: -73.9 },
    ]);

    assert.deepEqual(markers, [{
      id: 1,
      latitude: 45.5,
      longitude: -73.6,
      name: 'Open bakery',
      status: 'open',
      kind: 'restaurant',
      symbol: 'R',
    }]);
  });
});

describe('getRestaurantStaffMapMarkers', () => {
  it('shows the restaurant and its picked-up couriers, excluding invalid locations', () => {
    assert.deepEqual(getRestaurantStaffMapMarkers({
      restaurantId: 7,
      restaurantName: 'Sugar Cafe',
      status: 'open',
      latitude: 45.5,
      longitude: -73.6,
      activeCouriers: [
        { id: '22', name: 'Courier One', latitude: 45.51, longitude: -73.61 },
        { id: '23', name: 'Courier Two', latitude: 91, longitude: -73.62 },
      ],
    }), [{
      id: 7,
      latitude: 45.5,
      longitude: -73.6,
      name: 'Sugar Cafe',
      status: 'open',
      kind: 'restaurant',
      symbol: 'R',
    }, {
      id: '22',
      latitude: 45.51,
      longitude: -73.61,
      name: 'Courier One',
      status: 'carrying',
      kind: 'courier',
      symbol: 'C',
    }]);
  });
});

describe('getCourierMapMarkers', () => {
  it('shows pickup and customer locations after pickup, and omits unavailable coordinates', () => {
    const pickupRestaurant = {
      restaurantName: 'Sugar Cafe',
      latitude: 45.5,
      longitude: -73.6,
    };
    const customerLocation = { latitude: 45.51, longitude: -73.61 };

    assert.deepEqual(getCourierMapMarkers(
      pickupRestaurant,
      customerLocation,
      '42',
      'picked_up'
    ), [{
      id: '42',
      latitude: 45.5,
      longitude: -73.6,
      name: 'Sugar Cafe',
      status: 'picked_up',
      kind: 'restaurant',
      symbol: 'R',
    }, {
      id: '42-customer',
      latitude: 45.51,
      longitude: -73.61,
      name: 'Customer delivery location',
      status: 'picked_up',
      kind: 'customer',
      symbol: 'D',
    }]);

    assert.deepEqual(getCourierMapMarkers(
      pickupRestaurant,
      null,
      '42',
      'ready'
    ), [{
      id: '42',
      latitude: 45.5,
      longitude: -73.6,
      name: 'Sugar Cafe',
      status: 'ready',
      kind: 'restaurant',
      symbol: 'R',
    }]);
    assert.deepEqual(getCourierMapMarkers(null, null, null, 'ready'), []);
    assert.deepEqual(getCourierMapMarkers(null, {
      latitude: 91,
      longitude: -73.6,
    }, '42', 'picked_up'), []);
    assert.deepEqual(getCourierMapMarkers({
      restaurantName: 'Invalid cafe',
      latitude: 91,
      longitude: -73.6,
    }, null, '42', 'ready'), []);
  });
});
