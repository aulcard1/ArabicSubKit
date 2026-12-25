export type ManualTimingIssue = "invalid" | "nearby" | "implausible" | "inconsistent";
export type ManualTimingPoint = { t: number; at: number };
export type ManualTimingFit = {
  ratio: number; slope: number; offsetSec: number; issue: ManualTimingIssue | null;
  count: number; spanSec: number; maxResidualSec: number;
};
export const MIN_MANUAL_DRIFT_SPAN_SEC = 60;
export const MAX_MANUAL_DRIFT = .05;
export const MAX_MANUAL_ANCHOR_RESIDUAL_SEC = .75;
// Fractional seconds can land a few floating-point units beyond an inclusive limit.
const ROUNDING_SEC = 1e-9;

/** Each subtitle clock can have one reference; another click refines that reference. */
export function upsertManualPoint(points: ManualTimingPoint[], point: ManualTimingPoint) {
  const existing = points.findIndex(value => value.t === point.t);
  if (existing < 0) return [...points, point];
  return points.map((value, index) => index === existing ? point : value);
}

export function fitManualTiming(points: ManualTimingPoint[] = [], nudge = 0): ManualTimingFit {
  const byTime = new Map<number, ManualTimingPoint>();
  const fallback = (issue: ManualTimingIssue | null): ManualTimingFit => {
    const latest = issue === "invalid" ? undefined : points.at(-1);
    const offset = issue === "invalid" ? 0 : (latest ? latest.at - latest.t : 0) + nudge;
    if (!Number.isFinite(offset)) issue = "invalid";
    return {
      ratio: 1, slope: 0, offsetSec: issue === "invalid" ? 0 : offset,
      issue, count: byTime.size, spanSec: 0, maxResidualSec: 0,
    };
  };
  if (!Array.isArray(points) || !Number.isFinite(nudge)) return fallback("invalid");
  for (const point of points) {
    if (!point || !Number.isFinite(point.t) || point.t < 0) return fallback("invalid");
    byTime.set(point.t, point);
  }
  const ordered = [...byTime.values()].sort((a, b) => a.t - b.t);
  if (ordered.some(point => !Number.isFinite(point.at) || point.at < 0)) return fallback("invalid");
  if (ordered.length < 2) return fallback(null);
  const spanSec = ordered[ordered.length - 1].t - ordered[0].t;
  if (spanSec < MIN_MANUAL_DRIFT_SPAN_SEC - ROUNDING_SEC) return {...fallback("nearby"), spanSec};

  const meanT = ordered.reduce((sum, point) => sum + point.t, 0) / ordered.length;
  const meanDelta = ordered.reduce((sum, point) => sum + (point.at - point.t), 0) / ordered.length;
  let covariance = 0, variance = 0;
  for (const point of ordered) {
    const x = point.t - meanT;
    covariance += x * (point.at - point.t - meanDelta);
    variance += x * x;
  }
  const estimate = covariance / variance;
  if (!Number.isFinite(estimate) || Math.abs(estimate) > MAX_MANUAL_DRIFT + ROUNDING_SEC / spanSec)
    return {...fallback("implausible"), spanSec};
  const slope = Math.min(MAX_MANUAL_DRIFT, Math.max(-MAX_MANUAL_DRIFT, estimate));
  const offsetSec = meanDelta - slope * meanT;
  if (!Number.isFinite(offsetSec + nudge)) return fallback("invalid");
  let maxResidualSec = 0;
  for (const point of ordered) {
    const residual = Math.abs(point.at - point.t - (offsetSec + slope * point.t));
    maxResidualSec = Math.max(maxResidualSec, residual);
  }
  // A nearby reversed pair can pass a global residual check, but time cannot run backwards.
  if (maxResidualSec > MAX_MANUAL_ANCHOR_RESIDUAL_SEC + ROUNDING_SEC ||
      ordered.some((point, i) => i > 0 && point.at < ordered[i - 1].at))
    return {...fallback("inconsistent"), spanSec, maxResidualSec};
  return {ratio: 1 + slope, slope, offsetSec: offsetSec + nudge, issue: null,
    count: ordered.length, spanSec, maxResidualSec};
}
