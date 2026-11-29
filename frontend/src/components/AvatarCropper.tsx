import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { clampOffsets, coverScale, cropToBlob, MAX_ZOOM } from '../lib/cropImage';
import { Button } from './ui';

const VIEWPORT = 280;

type AvatarCropperProps = {
  imageUrl: string;
  busy?: boolean;
  onConfirm: (blob: Blob) => void;
  onCancel: () => void;
};

/** Square crop with a circular guide — avatars render as circles everywhere, so the crop is centered for that frame. */
export function AvatarCropper({ imageUrl, busy = false, onConfirm, onCancel }: AvatarCropperProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ offsetX: 0, offsetY: 0 });
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setZoom(1);
    setOffset({ offsetX: 0, offsetY: 0 });
    setNatural(null);
    setError(null);
  }, [imageUrl]);

  const geometry = natural ? {
    imageWidth: natural.width,
    imageHeight: natural.height,
    viewport: VIEWPORT,
    zoom,
    ...offset,
  } : null;
  const clamped = geometry ? clampOffsets(geometry) : { offsetX: 0, offsetY: 0 };
  const scale = natural ? coverScale(natural.width, natural.height, VIEWPORT) * zoom : 1;

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    drag.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current || !geometry) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    drag.current = { x: event.clientX, y: event.clientY };
    setOffset((prev) => clampOffsets({ ...geometry, offsetX: prev.offsetX + dx, offsetY: prev.offsetY + dy }));
  }

  function onPointerUp() {
    drag.current = null;
  }

  async function confirm() {
    if (!imgRef.current || !geometry) return;
    try {
      onConfirm(await cropToBlob(imgRef.current, geometry));
    } catch {
      setError('Could not crop this image — try another photo');
    }
  }

  return (
    <div className="space-y-4">
      <div
        className="relative mx-auto touch-none select-none overflow-hidden rounded-xl bg-teal-dark"
        style={{ width: VIEWPORT, height: VIEWPORT }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="application"
        aria-label="Crop area — drag to reposition the photo"
      >
        {natural ? (
          <img
            ref={imgRef}
            src={imageUrl}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{
              width: natural.width * scale,
              height: natural.height * scale,
              transform: `translate(calc(-50% + ${clamped.offsetX}px), calc(-50% + ${clamped.offsetY}px))`,
            }}
          />
        ) : (
          <img
            ref={imgRef}
            src={imageUrl}
            alt=""
            className="hidden"
            onLoad={(e) => {
              const img = e.currentTarget;
              setNatural({ width: img.naturalWidth, height: img.naturalHeight });
            }}
            onError={() => setError('Could not read this image — try another photo')}
          />
        )}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-0 rounded-full border-4 border-white/90 shadow-[0_0_0_999px_rgba(9,63,63,0.35)]" style={{ margin: 10 }} />
        </div>
      </div>
      <label className="block text-caption font-extrabold text-ink">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(e) => {
            const nextZoom = Number(e.target.value);
            setZoom(nextZoom);
            if (geometry) setOffset((prev) => clampOffsets({ ...geometry, zoom: nextZoom, ...prev }));
          }}
          className="mt-1 w-full accent-[var(--color-teal)]"
          aria-label="Zoom"
        />
      </label>
      {error ? <p role="alert" className="text-caption font-bold text-danger">{error}</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="secondary" onClick={onCancel} className="sm:flex-1">Back</Button>
        <Button type="button" disabled={busy || !natural || Boolean(error)} onClick={() => void confirm()} className="sm:flex-1">
          {busy ? 'Uploading…' : 'Use this photo'}
        </Button>
      </div>
    </div>
  );
}
