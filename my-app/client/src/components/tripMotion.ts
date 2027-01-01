interface Point { latitude: number; longitude: number }

// Short demo legs. Reaching the pin never confirms pickup or delivery.
export function courierPosition(from: Point, to: Point, elapsedMs: number, delivering: boolean) {
  const duration = delivering ? 120_000 : 60_000;
  const progress = Math.max(0, Math.min(1, elapsedMs / duration));
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * progress,
    longitude: from.longitude + (to.longitude - from.longitude) * progress,
    progress,
  };
}
