import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Button } from './ui';

const DEFAULT_CENTER: [number, number] = [-23.5505, -46.6333]; // São Paulo

type GeoHit = { lat: number; lon: number; display: string };

async function geocodeNominatim(query: string): Promise<GeoHit | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { 'accept-language': 'pt-BR,en' } });
  if (!res.ok) return null;
  const results = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  const hit = results[0];
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon), display: hit.display_name } : null;
}

async function geocodePhoton(query: string): Promise<GeoHit | null> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as { features?: { geometry: { coordinates: [number, number] }; properties?: Record<string, string | undefined> }[] };
  const hit = data.features?.[0];
  if (!hit) return null;
  const [lon, lat] = hit.geometry.coordinates;
  if (lat == null || lon == null) return null;
  const props = hit.properties ?? {};
  if ((props.countrycode ?? '').toLowerCase() !== 'br') return null;
  const display = [props.name, props.street, props.housenumber, props.district, props.city, props.state].filter(Boolean).join(', ');
  return { lat, lon, display };
}

// Brazilian addresses often carry complements ("Sala 101", "Loja 2",
// "Conjunto 35", "Bloco B") and CEPs that confuse geocoders — strip them.
function sanitizeAddress(raw: string): string {
  return raw
    .replace(/\b\d{5}-?\d{3}\b/g, '')
    .replace(/[,\s-]+\b(sala|sl|loja|lj|conjunto|conj|cj|bloco|bl|apto|ap|apartamento|andar|ed|edif[ií]cio|torre|sobreloja|mezanino|galp[aã]o|km|unidade)\b[^,]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[,\s]+$/, '')
    .trim();
}

async function geocodeBestEffort(query: string): Promise<GeoHit | null> {
  const cleaned = sanitizeAddress(query);
  const attempts: ((q: string) => Promise<GeoHit | null>)[] = [geocodeNominatim, geocodePhoton];
  const queries = cleaned !== query ? [query, cleaned] : [query];
  for (const q of queries) {
    for (const attempt of attempts) {
      try {
        const hit = await attempt(q);
        if (hit) return hit;
      } catch {
        // try the next strategy
      }
    }
  }
  return null;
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
      const hit = await geocodeBestEffort(address.trim());
      if (!hit) {
        setError('Address not found — try street + number + city (e.g. "Av. Paulista, 1578, São Paulo"), or click on the map below to place the pin manually.');
      } else {
        onPick(hit.lat.toFixed(6), hit.lon.toFixed(6));
        setResolved(hit.display);
      }
    } catch {
      setError('Address search is unavailable right now — you can still click on the map below to place the pin manually.');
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
