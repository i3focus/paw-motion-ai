import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export type MapPin = {
  id: string;
  lat: number;
  lng: number;
  emoji: string;
  label: string;
  lost?: boolean;
  sponsored?: boolean;
};

function pinHtml(emoji: string, lost: boolean, sponsored: boolean, focused: boolean) {
  const base = `display:grid;place-items:center;width:36px;height:36px;border-radius:9999px;font-size:18px;background:${lost ? '#FDECE8' : sponsored ? '#FDF1DC' : '#fff'};box-shadow:0 2px 8px rgba(9,63,63,.25);`;
  const ring = lost ? `border:2px solid #D64541;${focused ? 'transform:scale(1.2);border-width:3px;' : ''}`
    : sponsored ? 'border:2px solid #F2A33A;' : '';
  return `<div style="${base}${ring}">${emoji}</div>`;
}

export function PlacesMap({
  center,
  pins,
  focusedId,
  onSelect,
  className = '',
}: {
  center: { lat: number; lng: number };
  pins: MapPin[];
  focusedId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const userRef = useRef<L.CircleMarker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, { center: [center.lat, center.lng], zoom: 14, scrollWheelZoom: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      userRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const current = map.getCenter();
    const moved = Math.abs(current.lat - center.lat) > 0.02 || Math.abs(current.lng - center.lng) > 0.02;
    if (moved) map.setView([center.lat, center.lng], map.getZoom());
    if (userRef.current) userRef.current.remove();
    userRef.current = L.circleMarker([center.lat, center.lng], {
      radius: 8,
      color: '#ffffff',
      weight: 3,
      fillColor: '#0F5C5C',
      fillOpacity: 1,
    }).addTo(map);
  }, [center.lat, center.lng]);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const pin of pins) {
      const icon = L.divIcon({
        className: '',
        html: pinHtml(pin.emoji, Boolean(pin.lost), Boolean(pin.sponsored), pin.id === focusedId),
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      const marker = L.marker([pin.lat, pin.lng], { icon, title: pin.label });
      marker.on('click', () => onSelectRef.current?.(pin.id));
      marker.addTo(layer);
    }
  }, [pins, focusedId]);

  return <div ref={containerRef} className={className} style={{ minHeight: 420 }} aria-label="Map" role="application" />;
}
