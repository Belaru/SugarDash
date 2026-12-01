export interface MapMarker {
  id: number | string;
  latitude: number;
  longitude: number;
  name: string;
  status: string;
  kind: 'restaurant' | 'courier' | 'customer';
  symbol: string;
  queueLevel?: 'long' | 'building' | 'short';
  queueCount?: number;
}

export interface RestaurantMapLocation {
  restaurantId: number;
  restaurantName: string;
  status: string;
  latitude: number;
  longitude: number;
}
