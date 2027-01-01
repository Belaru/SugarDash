import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './MapWidget.css';
import type { MapMarker } from './mapTypes';

import type { Tracking } from '../api/orders';
import { courierPosition } from './tripMotion';

interface MapWidgetProps {
  markers: readonly MapMarker[];
  ariaLabel: string;
  className?: string;
  motion?: { trip: NonNullable<Tracking['trip']>; receivedAt: number; delivering: boolean };
  onPin?: (latitude: number, longitude: number) => void;
  onTileError?: () => void;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character);
}

function statusClass(status: string): string {
  return status.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export function MapWidget({ markers, ariaLabel, className, onTileError, motion, onPin }: MapWidgetProps) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const fittedLocationKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!mapElement.current) return;

    const map = L.map(mapElement.current, { zoomControl: true, scrollWheelZoom: true });
    const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    });
    tileLayer.on('tileerror', () => onTileError?.());
    tileLayer.addTo(map);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(mapElement.current);
    mapRef.current = map;
    markerLayerRef.current = L.layerGroup().addTo(map);
    fittedLocationKeyRef.current = null;

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
      fittedLocationKeyRef.current = null;
    };
  }, [onTileError]);

  useEffect(() => {
    const map = mapRef.current;
    const markerLayer = markerLayerRef.current;
    if (!map || !markerLayer) return;

    markerLayer.clearLayers();
    const locations: L.LatLngExpression[] = [];

    markers.forEach((marker) => {
      if (!Number.isFinite(marker.latitude)
        || marker.latitude < -90
        || marker.latitude > 90
        || !Number.isFinite(marker.longitude)
        || marker.longitude < -180
        || marker.longitude > 180) {
        return;
      }

      const point: L.LatLngExpression = [marker.latitude, marker.longitude];
      locations.push(point);
      const queueDetail = marker.queueLevel
        ? `<br>Preparation queue: <strong>${escapeHtml(marker.queueLevel)}</strong> (${marker.queueCount ?? 0} queued)`
        : '';
      const name = escapeHtml(marker.name);
      const status = escapeHtml(marker.status.replace(/_/g, ' '));
      const icon = L.divIcon({
        className: 'location-marker-icon',
        html: `<span class="location-marker ${marker.kind}-marker${marker.queueLevel ? ` queue-${marker.queueLevel}` : ''}" title="${name}"><span class="marker-letter">${escapeHtml(marker.symbol)}</span><i class="status-dot status-${statusClass(marker.status)}"></i></span>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      L.marker(point, {
        icon,
        zIndexOffset: marker.kind === 'restaurant' ? 1000 : marker.kind === 'customer' ? 500 : 0,
      })
        .bindTooltip(`<strong>${name}</strong><br>${status}${queueDetail}`, {
          direction: 'top',
          offset: [0, -16],
        })
        .bindPopup(`<strong>${name}</strong><br>${status}${queueDetail}`)
        .addTo(markerLayer);
    });

    if (motion) locations.push([motion.trip.origin.latitude, motion.trip.origin.longitude]);
    const locationKey = JSON.stringify(locations);
    if (locationKey === fittedLocationKeyRef.current) return;
    fittedLocationKeyRef.current = locationKey;

    if (locations.length === 1) {
      map.setView(locations[0], 14);
    } else if (locations.length > 1) {
      map.fitBounds(L.latLngBounds(locations), { padding: [56, 56], maxZoom: 15 });
    } else {
      map.setView([45.5017, -73.5673], 12);
    }
  }, [markers, motion, onTileError]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPin) return;
    const pin = ({ latlng }: L.LeafletMouseEvent) => onPin(latlng.lat, latlng.lng);
    map.on('click', pin);
    return () => { map.off('click', pin); };
  }, [onPin, onTileError]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !motion) return;
    const { trip, receivedAt, delivering } = motion;
    const { origin, destination, elapsedMs } = trip;
    const start: L.LatLngTuple = [origin.latitude, origin.longitude];
    const end: L.LatLngTuple = destination ? [destination.latitude, destination.longitude] : start;
    const layer = L.layerGroup().addTo(map);
    L.polyline([start, end], { color: 'white', weight: 8 }).addTo(layer);
    L.polyline([start, end], { color: '#7656a8', weight: 4, dashArray: '6 8' }).addTo(layer);
    const traveled = L.polyline([], { color: '#7656a8', weight: 4 }).addTo(layer);
    const icon = L.divIcon({
      className: 'trip-courier',
      iconSize: [36, 36],
      iconAnchor: [18, 44],
      html: '',
    });
    const marker = L.marker(start, { icon, title: 'Courier (simulated)', zIndexOffset: 2000 })
      .bindTooltip('Courier (simulated)').addTo(layer);
    let timer = 0;
    function move() {
      const point = courierPosition(origin, destination ?? origin, elapsedMs + performance.now() - receivedAt, delivering);
      const current: L.LatLngTuple = [point.latitude, point.longitude];
      marker.setLatLng(current);
      traveled.setLatLngs([start, current]);
      if (destination && point.progress < 1) timer = window.setTimeout(move, 100);
    }
    move();
    return () => {
      window.clearTimeout(timer);
      layer.remove();
    };
  }, [motion, onTileError]);

  return (
    <div
      ref={mapElement}
      className={['map-widget', className].filter(Boolean).join(' ')}
      role="application"
      aria-label={ariaLabel}
    />
  );
}
