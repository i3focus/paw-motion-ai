import { describe, expect, it } from 'vitest';
import { clampOffsets, coverScale, cropSourceRect } from './cropImage';

describe('coverScale', () => {
  it('scales so the smaller dimension covers the viewport', () => {
    expect(coverScale(1000, 500, 280)).toBeCloseTo(280 / 500);
    expect(coverScale(500, 1000, 280)).toBeCloseTo(280 / 500);
    expect(coverScale(280, 280, 280)).toBe(1);
  });

  it('is safe for degenerate input', () => {
    expect(coverScale(0, 100, 280)).toBe(1);
  });
});

describe('clampOffsets', () => {
  const base = { imageWidth: 1000, imageHeight: 500, viewport: 280 };

  it('centers when the image exactly fits', () => {
    const clamped = clampOffsets({ ...base, zoom: 1, offsetX: 0, offsetY: 0 });
    expect(clamped.offsetX).toBe(0);
    expect(clamped.offsetY).toBe(0);
  });

  it('prevents panning beyond the image edges', () => {
    // zoom 1: scaled = 560x280 — horizontal slack = (560-280)/2 = 140, vertical slack = 0
    const clamped = clampOffsets({ ...base, zoom: 1, offsetX: 500, offsetY: 100 });
    expect(clamped.offsetX).toBe(140);
    expect(clamped.offsetY).toBe(0);
    const negative = clampOffsets({ ...base, zoom: 1, offsetX: -500, offsetY: -100 });
    expect(negative.offsetX).toBe(-140);
    expect(negative.offsetY).toBe(0);
  });

  it('allows more panning when zoomed in', () => {
    // zoom 2: scaled = 1120x560 — slack x = 420, y = 140
    const clamped = clampOffsets({ ...base, zoom: 2, offsetX: 300, offsetY: 200 });
    expect(clamped.offsetX).toBe(300);
    expect(clamped.offsetY).toBe(140);
  });
});

describe('cropSourceRect', () => {
  it('maps the viewport back to source pixels centered at zero offset', () => {
    // 1000x500 image in a 280 viewport at zoom 1: scale = 0.56, visible size = 500px of source
    const rect = cropSourceRect({ imageWidth: 1000, imageHeight: 500, viewport: 280, zoom: 1, offsetX: 0, offsetY: 0 });
    expect(rect.size).toBeCloseTo(500);
    expect(rect.sx).toBeCloseTo(250);
    expect(rect.sy).toBeCloseTo(0);
  });

  it('stays inside the image when panning to the extreme', () => {
    const rect = cropSourceRect({ imageWidth: 1000, imageHeight: 500, viewport: 280, zoom: 1, offsetX: 9999, offsetY: 0 });
    expect(rect.sx).toBeGreaterThanOrEqual(0);
    expect(rect.sx + rect.size).toBeLessThanOrEqual(1000.01);
    expect(rect.sy).toBeGreaterThanOrEqual(0);
    expect(rect.sy + rect.size).toBeLessThanOrEqual(500.01);
  });
});
