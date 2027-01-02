import { useCallback, useEffect, useState } from 'react';
import { getTracking, type Tracking } from '../api/orders';
import { MapWidget } from './MapWidget';
import { getCourierMapMarkers } from './courierMapMarkers';

interface Props {
  token: string;
  orderId: number;
  onStatus?: (id: number, status: Tracking['status'], cancellation: Tracking['cancellation']) => void;
}

export function DeliveryMap({ token, orderId, onStatus }: Props) {
  const [data, setData] = useState<(Tracking & { receivedAt: number }) | null>(null);
  const [error, setError] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const tileError = useCallback(() => setTilesFailed(true), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const result = await getTracking(token, orderId, controller.signal);
        if (controller.signal.aborted) return;
        setError(false);
        setData({ ...result, receivedAt: performance.now() });
        onStatus?.(orderId, result.status, result.cancellation);
      } catch {
        if (controller.signal.aborted) return;
        setError(true);
      }
      timer = window.setTimeout(poll, 6000);
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [token, orderId, onStatus]);

  if (error) return <p role="status">Tracking unavailable. Retrying...</p>;
  if (!data) return <p role="status">Loading delivery map...</p>;
  const { trip, status, receivedAt } = data;
  if (!trip) return <p className="muted">The map will appear when a courier accepts this order.</p>;
  const delivering = status === 'picked_up';
  const markers = getCourierMapMarkers(trip.restaurant, delivering ? trip.destination : null, String(orderId), status);
  return (
    <section className="delivery-trip" aria-label="Delivery tracking">
      <header>
        <strong>{delivering ? 'Out for delivery' : 'Pickup at ' + trip.restaurant.restaurantName}</strong>
        <span>Simulated movement</span>
      </header>
      <MapWidget markers={markers} motion={{ trip, receivedAt, delivering }}
        ariaLabel="Simulated courier route" onTileError={tileError} />
      <footer>
        <span><b className="courier-marker" aria-hidden="true" />Courier</span>
        <span><b className="restaurant-marker" aria-hidden="true" />Pickup</span>
        {delivering && trip.destination && <span><b className="customer-marker" aria-hidden="true" />Drop-off</span>}
      </footer>
      {!trip.destination && <p role="status">No delivery pin saved. Showing the pickup location only.</p>}
      {tilesFailed && <p role="status">Map tiles unavailable. Check your connection.</p>}
    </section>
  );
}
