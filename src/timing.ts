export type ManualTimingIssue = "invalid" | "nearby" | "implausible" | "inconsistent";
export type ManualTimingPoint = { t: number; at: number };
export type ManualTimingFit = {
  ratio: number; slope: number; offsetSec: number; issue: ManualTimingIssue | null;
  count: number; spanSec: number; maxResidualSec: number;
};
export const MIN_MANUAL_DRIFT_SPAN_SEC = 60;
export const MAX_MANUAL_DRIFT = .05;
export const MAX_MANUAL_ANCHOR_RESIDUAL_SEC = .75;

/** Each subtitle clock can have one reference; another click refines that reference. */
export function upsertManualPoint(points: ManualTimingPoint[], point: ManualTimingPoint) {
  const existing = points.findIndex(value => value.t === point.t);
  if (existing < 0) return [...points, point];
  return points.map((value, index) => index === existing ? point : value);
}

export function fitManualTiming(points: ManualTimingPoint[] = [], nudge = 0): ManualTimingFit {
  const unique = points.reduce(upsertManualPoint, []);
  const latest = unique.at(-1);
  const fallback = (issue: ManualTimingIssue | null) => ({
    ratio: 1, slope: 0, offsetSec: (latest ? latest.at - latest.t : 0) + nudge,
    issue, count: unique.length, spanSec: 0, maxResidualSec: 0,
  });
  if (!Number.isFinite(nudge) || unique.some(point => !Number.isFinite(point.t) ||
      !Number.isFinite(point.at) || point.t < 0 || point.at < 0)) return fallback('invalid');
  if (unique.length < 2) return fallback(null);
  const ordered = unique.slice().sort((a, b) => a.t - b.t);
  const spanSec = ordered[ordered.length - 1].t - ordered[0].t;
  if (spanSec < MIN_MANUAL_DRIFT_SPAN_SEC) return {...fallback('nearby'), spanSec};

  const meanT = unique.reduce((sum, point) => sum + point.t, 0) / unique.length;
  const meanDelta = unique.reduce((sum, point) => sum + point.at - point.t, 0) / unique.length;
  let covariance = 0, variance = 0;
  for (const point of unique) {
    const x = point.t - meanT;
    covariance += x * (point.at - point.t - meanDelta);
    variance += x * x;
  }
  const slope = covariance / variance;
  if (!Number.isFinite(slope) || Math.abs(slope) > MAX_MANUAL_DRIFT)
    return {...fallback('implausible'), spanSec};
  const offsetSec = meanDelta - slope * meanT;
  const maxResidualSec = Math.max(...unique.map(point => Math.abs(point.at - point.t - (offsetSec + slope * point.t))));
  if (maxResidualSec > MAX_MANUAL_ANCHOR_RESIDUAL_SEC)
    return {...fallback('inconsistent'), spanSec, maxResidualSec};
  return {ratio: 1 + slope, slope, offsetSec: offsetSec + nudge, issue: null,
    count: unique.length, spanSec, maxResidualSec};
}
