import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from './ui';

const DEFAULT_CENTER: [number, number] = [-23.5505, -46.6333]; // São Paulo

type NominatimResult = { lat: string; lon: string; display_name: string };

async function geocode(query: string): Promise<NominatimResult | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'accept-language': 'pt-BR,en' } });
  if (!res.ok) throw new Error('Address search is unavailable right now');
  const results = (await res.json()) as NominatimResult[];
  return results[0] ?? null;
}

export function LocationPicker({
  address,
  latitude,
  longitude,
  onPick,
}: {
  address: string;
  latitude: string;
  longitude: string;
  onPick: (lat: string, lng: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  const lat = Number(latitude);
  const lng = Number(longitude);
  const hasCoords = latitude.trim() !== '' && longitude.trim() !== '' && !Number.isNaN(lat) && !Number.isNaN(lng);

  function placeMarker(position: L.LatLng) {
    const map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.setLatLng(position);
    } else {
      const marker = L.marker(position, { draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onPickRef.current(pos.lat.toFixed(6), pos.lng.toFixed(6));
      });
      markerRef.current = marker;
    }
  }

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const start = hasCoords ? ([lat, lng] as [number, number]) : DEFAULT_CENTER;
    const map = L.map(containerRef.current, { center: start, zoom: hasCoords ? 16 : 11 });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      placeMarker(e.latlng);
      onPickRef.current(e.latlng.lat.toFixed(6), e.latlng.lng.toFixed(6));
      setError(null);
    });
    mapRef.current = map;
    if (hasCoords) placeMarker(L.latLng(lat, lng));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasCoords) return;
    const current = map.getCenter();
    if (Math.abs(current.lat - lat) > 0.005 || Math.abs(current.lng - lng) > 0.005) {
      map.setView([lat, lng], Math.max(map.getZoom(), 15));
    }
    placeMarker(L.latLng(lat, lng));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, hasCoords]);

  useEffect(() => () => {
    mapRef.current?.remove();
    mapRef.current = null;
    markerRef.current = null;
  }, []);

  async function find() {
    if (!address.trim() || busy) return;
    setBusy(true);
    setError(null);
    setResolved(null);
    try {
      let hit = await geocode(address.trim());
      if (!hit && !/brasil|brazil/i.test(address)) {
        hit = await geocode(`${address.trim()}, Brasil`);
      }
      if (!hit) {
        setError('Address not found — add city and state (e.g. "…, São Paulo, SP"), or click on the map below to place the pin manually.');
      } else {
        onPick(Number(hit.lat).toFixed(6), Number(hit.lon).toFixed(6));
        setResolved(hit.display_name);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Address search failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 sm:col-span-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={find} disabled={busy || !address.trim()}>
          {busy ? 'Searching…' : '📍 Find coordinates from address'}
        </Button>
        <span className="text-caption font-bold text-teal">Or click on the map to place the pin — drag it to fine-tune.</span>
      </div>
      {resolved ? <p className="text-caption text-muted">📌 {resolved}</p> : null}
      {error ? <p className="text-caption font-bold text-danger">{error}</p> : null}
      <div ref={containerRef} className="h-52 w-full overflow-hidden rounded-lg border-2 border-line" aria-label="Location map" />
    </div>
  );
}
