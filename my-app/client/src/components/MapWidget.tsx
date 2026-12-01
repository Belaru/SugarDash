import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './MapWidget.css';
import type { MapMarker } from './mapTypes';

interface MapWidgetProps {
  markers: readonly MapMarker[];
  ariaLabel: string;
  className?: string;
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

export function MapWidget({ markers, ariaLabel, className, onTileError }: MapWidgetProps) {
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
    mapRef.current = map;
    markerLayerRef.current = L.layerGroup().addTo(map);
    fittedLocationKeyRef.current = null;

    return () => {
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
  }, [markers]);

  return (
    <div
      ref={mapElement}
      className={['map-widget', className].filter(Boolean).join(' ')}
      role="application"
      aria-label={ariaLabel}
    />
  );
}
