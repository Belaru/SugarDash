import type { MapMarker, RestaurantMapLocation } from './mapTypes.ts';

export function getOpenRestaurantMarkers(restaurants: readonly RestaurantMapLocation[]): MapMarker[] {
  return restaurants
    .filter((restaurant) => restaurant.status === 'open'
      && Number.isFinite(restaurant.latitude)
      && restaurant.latitude >= -90
      && restaurant.latitude <= 90
      && Number.isFinite(restaurant.longitude)
      && restaurant.longitude >= -180
      && restaurant.longitude <= 180)
    .map((restaurant) => ({
      id: restaurant.restaurantId,
      latitude: restaurant.latitude,
      longitude: restaurant.longitude,
      name: restaurant.restaurantName,
      status: restaurant.status,
      kind: 'restaurant',
      symbol: 'R',
    }));
}
