// Shared slider math; rounding guarantees a 1% step even with high density touch input.
export const RATE_SLIDER_INSET = 14;
export const RATE_SLIDER_FEEDBACK_INTERVAL_MS = 45;
export function rateFromTrackPosition(x: number, width: number, inset = RATE_SLIDER_INSET): number | null {
  if (![x,width,inset].every(Number.isFinite) || width <= 2 * inset || inset < 0) return null;
  return Math.max(0, Math.min(100, Math.round((x - inset) * 100 / (width - 2 * inset))));
}
export function incrementRate(value: number, delta: number): number {
  return Math.max(0, Math.min(100, Math.round(value + delta)));
}
/** Only genuine steps produce feedback. Coalesce rapid scrubbing to avoid continuous vibration. */
export function makeRateStepFeedback(
  emit: () => void,
  clock: () => number = Date.now,
  minInterval = RATE_SLIDER_FEEDBACK_INTERVAL_MS,
) {
  let lastTime = -Infinity;
  return (before: number, after: number): boolean => {
    if (before === after) return false;
    const now = clock();
    if (!Number.isFinite(now) || now - lastTime < minInterval) return false;
    lastTime = now;
    emit();
    return true;
  };
}
