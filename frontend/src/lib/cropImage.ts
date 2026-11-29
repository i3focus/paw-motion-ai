export type CropGeometry = {
  imageWidth: number;
  imageHeight: number;
  viewport: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export const MAX_ZOOM = 3;

/** Scale at which the image exactly covers the square viewport (zoom = 1). */
export function coverScale(imageWidth: number, imageHeight: number, viewport: number): number {
  if (imageWidth <= 0 || imageHeight <= 0 || viewport <= 0) return 1;
  return Math.max(viewport / imageWidth, viewport / imageHeight);
}

/** Clamp pan offsets so the scaled image always fully covers the square viewport. */
export function clampOffsets(geometry: CropGeometry): { offsetX: number; offsetY: number } {
  const scale = coverScale(geometry.imageWidth, geometry.imageHeight, geometry.viewport) * geometry.zoom;
  const scaledW = geometry.imageWidth * scale;
  const scaledH = geometry.imageHeight * scale;
  const maxX = Math.max(0, (scaledW - geometry.viewport) / 2);
  const maxY = Math.max(0, (scaledH - geometry.viewport) / 2);
  const clamp = (value: number, max: number) => {
    const result = Math.min(max, Math.max(-max, value));
    return Object.is(result, -0) ? 0 : result;
  };
  return {
    offsetX: clamp(geometry.offsetX, maxX),
    offsetY: clamp(geometry.offsetY, maxY),
  };
}

/** Pixel rectangle of the source image visible inside the viewport, for verification/tests. */
export function cropSourceRect(geometry: CropGeometry): { sx: number; sy: number; size: number } {
  const clamped = clampOffsets(geometry);
  const scale = coverScale(geometry.imageWidth, geometry.imageHeight, geometry.viewport) * geometry.zoom;
  const size = geometry.viewport / scale;
  const centerX = geometry.imageWidth / 2 - clamped.offsetX / scale;
  const centerY = geometry.imageHeight / 2 - clamped.offsetY / scale;
  return { sx: centerX - size / 2, sy: centerY - size / 2, size };
}

/** Render the cropped square region to a JPEG blob at outputSize pixels. */
export async function cropToBlob(image: HTMLImageElement, geometry: CropGeometry, outputSize = 512): Promise<Blob> {
  const rect = cropSourceRect(geometry);
  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, rect.sx, rect.sy, rect.size, rect.size, 0, 0, outputSize, outputSize);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))), 'image/jpeg', 0.9);
  });
}
