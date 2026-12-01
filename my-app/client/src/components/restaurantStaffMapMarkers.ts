import type { MapMarker, RestaurantMapLocation } from './mapTypes.ts';

export interface RestaurantStaffMapLocation extends RestaurantMapLocation {
	activeCouriers?: readonly {
		id: string;
		name: string;
		latitude: number;
		longitude: number;
	}[];
}

function hasValidCoordinates(location: { latitude: number; longitude: number }): boolean {
	return Number.isFinite(location.latitude)
		&& location.latitude >= -90
		&& location.latitude <= 90
		&& Number.isFinite(location.longitude)
		&& location.longitude >= -180
		&& location.longitude <= 180;
}

export function getRestaurantStaffMapMarkers(restaurant: RestaurantStaffMapLocation): MapMarker[] {
	const markers: MapMarker[] = [];

	if (hasValidCoordinates(restaurant)) {
		markers.push({
			id: restaurant.restaurantId,
			latitude: restaurant.latitude,
			longitude: restaurant.longitude,
			name: restaurant.restaurantName,
			status: restaurant.status,
			kind: 'restaurant',
			symbol: 'R',
		});
	}

	for (const courier of restaurant.activeCouriers ?? []) {
		if (!hasValidCoordinates(courier)) {
			continue;
		}

		markers.push({
			id: courier.id,
			latitude: courier.latitude,
			longitude: courier.longitude,
			name: courier.name,
			status: 'carrying',
			kind: 'courier',
			symbol: 'C',
		});
	}

	return markers;
}
