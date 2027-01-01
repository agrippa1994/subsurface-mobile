// AI-generated (Claude)
// Port of core/subsurface-float.h.

export const nearlyEqual = (a: number, b: number): boolean =>
  Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b));

export const nearly0 = (value: number): boolean => Math.abs(value) <= 1e-6;
