import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Pool } from 'pg';
import { CourierStatus } from '../../domain/DLV/CourierStatus.js';
import { PostgresCourierStore } from './PostgresCourierStore.js';

function asPool(value: unknown): Pool {
  return value as Pool;
}

describe('PostgresCourierStore', () => {
  it('returns the active order pickup restaurant coordinates', async () => {
    const store = new PostgresCourierStore(asPool({
      query: async () => ({
        rows: [{
          accountID: '12',
          accountName: 'Courier',
          courierStatus: CourierStatus.ASSIGNED,
          currentOrderId: '42',
          currentOrderStatus: 'ready',
          currentOrderRestaurantName: 'Sugar Cafe',
          currentOrderRestaurantPosition: '45.5,-73.6',
          currentCustomerLatitude: 45.51,
          currentCustomerLongitude: -73.61,
          currentOfferId: null,
          currentOfferStatus: null,
          currentOfferRestaurantName: null,
          currentOfferRestaurantPosition: null,
        }],
      }),
    }));

    const courier = await store.findById('12');

    assert.deepEqual(courier?.pickupRestaurant, {
      restaurantName: 'Sugar Cafe',
      latitude: 45.5,
      longitude: -73.6,
    });
    assert.equal(courier?.customerLocation, null);
  });

  it('returns customer coordinates only after the active order is picked up', async () => {
    const store = new PostgresCourierStore(asPool({
      query: async () => ({
        rows: [{
          accountID: '12',
          accountName: 'Courier',
          courierStatus: CourierStatus.CARRYING,
          currentOrderId: '42',
          currentOrderStatus: 'picked_up',
          currentOrderRestaurantName: 'Sugar Cafe',
          currentOrderRestaurantPosition: '45.5,-73.6',
          currentCustomerLatitude: 45.51,
          currentCustomerLongitude: -73.61,
          currentOfferId: null,
          currentOfferStatus: null,
          currentOfferRestaurantName: null,
          currentOfferRestaurantPosition: null,
        }],
      }),
    }));

    const courier = await store.findById('12');

    assert.deepEqual(courier?.customerLocation, {
      latitude: 45.51,
      longitude: -73.61,
    });
  });

  it('uses the offered order pickup location before it is accepted', async () => {
    const store = new PostgresCourierStore(asPool({
      query: async () => ({
        rows: [{
          accountID: '12',
          accountName: 'Courier',
          courierStatus: CourierStatus.IDLE,
          currentOrderId: null,
          currentOrderStatus: null,
          currentOrderRestaurantName: null,
          currentOrderRestaurantPosition: null,
          currentCustomerLatitude: null,
          currentCustomerLongitude: null,
          currentOfferId: '42',
          currentOfferStatus: 'ready',
          currentOfferRestaurantName: 'Sugar Cafe',
          currentOfferRestaurantPosition: '45.5,-73.6',
        }],
      }),
    }));

    const courier = await store.findById('12');

    assert.deepEqual(courier?.pickupRestaurant, {
      restaurantName: 'Sugar Cafe',
      latitude: 45.5,
      longitude: -73.6,
    });
  });
});
