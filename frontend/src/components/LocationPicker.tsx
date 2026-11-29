import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from './ui';

type NominatimResult = { lat: string; lon: string; display_name: string };

async function geocode(query: string): Promise<NominatimResult | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`;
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

  useEffect(() => {
    if (!hasCoords || !containerRef.current) return;
    if (!mapRef.current) {
      const map = L.map(containerRef.current, { center: [lat, lng], zoom: 16 });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      }).addTo(map);
      const marker = L.marker([lat, lng], { draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onPickRef.current(pos.lat.toFixed(6), pos.lng.toFixed(6));
      });
      map.on('click', (e: L.LeafletMouseEvent) => {
        marker.setLatLng(e.latlng);
        onPickRef.current(e.latlng.lat.toFixed(6), e.latlng.lng.toFixed(6));
      });
      markerRef.current = marker;
      mapRef.current = map;
    } else {
      mapRef.current.setView([lat, lng]);
      markerRef.current?.setLatLng([lat, lng]);
    }
  }, [hasCoords, lat, lng]);

  useEffect(() => {
    if (!hasCoords && mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
      markerRef.current = null;
    }
  }, [hasCoords]);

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
      const hit = await geocode(address.trim());
      if (!hit) {
        setError('Address not found — try adding city and state (e.g. "…, São Paulo, SP").');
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
        {hasCoords ? <span className="text-caption font-bold text-teal">Drag the pin or click the map to fine-tune.</span> : null}
      </div>
      {resolved ? <p className="text-caption text-muted">📌 {resolved}</p> : null}
      {error ? <p className="text-caption font-bold text-danger">{error}</p> : null}
      {hasCoords ? <div ref={containerRef} className="h-52 w-full overflow-hidden rounded-lg border-2 border-line" aria-label="Location preview map" /> : null}
    </div>
  );
}
