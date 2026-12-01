import type { CourierCustomerLocation, CourierPickupRestaurant } from '../types/courier';
import type { MapMarker } from './mapTypes';

function hasValidCoordinates<T extends CourierCustomerLocation | CourierPickupRestaurant>(
  location: T | null
): location is T {
  return location !== null
    && Number.isFinite(location.latitude)
    && location.latitude >= -90
    && location.latitude <= 90
    && Number.isFinite(location.longitude)
    && location.longitude >= -180
    && location.longitude <= 180;
}

export function getCourierMapMarkers(
  pickupRestaurant: CourierPickupRestaurant | null,
  customerLocation: CourierCustomerLocation | null,
  orderId: string | null,
  orderStatus: string
): MapMarker[] {
  const markers: MapMarker[] = [];
  const markerId = orderId ?? 'pickup-offer';

  if (hasValidCoordinates(pickupRestaurant)) {
    markers.push({
      id: markerId,
      latitude: pickupRestaurant.latitude,
      longitude: pickupRestaurant.longitude,
      name: pickupRestaurant.restaurantName,
      status: orderStatus,
      kind: 'restaurant',
      symbol: 'R',
    });
  }

  if (hasValidCoordinates(customerLocation)) {
    markers.push({
      id: `${markerId}-customer`,
      latitude: customerLocation.latitude,
      longitude: customerLocation.longitude,
      name: 'Customer delivery location',
      status: orderStatus,
      kind: 'customer',
      symbol: 'D',
    });
  }

  return markers;
}
