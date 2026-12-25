import test from "node:test";
import assert from "node:assert/strict";
import { fitManualTiming, normalizeSrtCueSeparators, repairSubtitle } from "../dist/index.js";

const first = "1\r\n00:00:01,000 --> 00:00:02,000\r\nأهلاً\n";
const second = "2\n00:00:03,000 --> 00:00:04,000\nكيف حالك؟";

test("a missing SRT separator changes only the local line break", () => {
  const result = normalizeSrtCueSeparators(first + second);
  assert.equal(result, first + "\n" + second);
  assert.equal(normalizeSrtCueSeparators(result), result);
  for (const eol of ["\n", "\r", "\r\n"]) {
    const replace = s => s.replace(/\r?\n/g, eol);
    assert.equal(normalizeSrtCueSeparators(replace(first + second)), replace(first + "\n" + second));
  }
});

test("space-only separators reset numbering and do not create phantom blank lines", () => {
  const input = first + " \t\n" + second;
  assert.equal(normalizeSrtCueSeparators(input), input);
  const gap = first + " \t\n" + second.replace(/^2/, "8") + "\r\n";
  const next = " 9 \r\n00:00:05,000 --> 00:00:06,000 X1:12 X2:55\r\n2026\r\n";
  const repaired = repairSubtitle(new TextEncoder().encode(gap + next),
    { format: "srt", rtl: false, shiftMs: 250 });
  assert.equal(repaired.cues, 3);
  assert.equal(repaired.separatorsFixed, true);
  assert.ok(repaired.text.endsWith("\r\n\r\n" + next.replaceAll(",000", ",250")));
});

test("separator recovery covers short and extended clocks, mixed fractions and overlaps", () => {
  for (const range of ["00:01.5 --> 00:02,25", "123:00:01,001-->123:00:01,01"]) {
    const cue = "02\n" + range + "\nنعم";
    const result = repairSubtitle(new TextEncoder().encode(first + cue), { format: "srt", rtl: false });
    assert.equal(result.text, first + "\n" + cue);
    assert.equal(result.cues, 2);
    assert.equal(result.overlaps, range.startsWith("00:") ? 1 : 0);
  }
});

test("numeric dialogue, nonconsecutive IDs and invalid clocks are not split", () => {
  for (const tail of [
    "2\n2026\nأين؟", "2\n00:01 --> 00:02", "3\n00:00:03,000 --> 00:00:04,000",
    "2\n00:01:00,1 --> 00:01:00,100", "2\n00:01:00,501 --> 00:01:00,5",
    "2\n00:60:00,000 --> 02:00:04,000", "2\n00:00:03,000 --> 00:00:04,000 حرفيًا",
  ]) assert.equal(normalizeSrtCueSeparators(first + tail), first + tail);
});

test("Arabic-Indic and Persian cue numbers keep their spelling", () => {
  for (const [one, two] of [["١", "٢"], ["۰۱", "۰۲"]]) {
    const a = first.replace(/^1/, one) + two + "\nقالها مرتين\n";
    const b = second.replace(/^2/, two);
    assert.equal(normalizeSrtCueSeparators(a + b), a + "\n" + b);
  }
});

test("a decimal drift exactly at either 5% boundary is valid", () => {
  for (const [at, ratio] of [[66.15, 1.05], [59.85, 0.95]]) {
    const fit = fitManualTiming([{ t: 63, at }, { t: 0, at: 0 }]);
    assert.equal(fit.issue, null);
    assert.ok(Math.abs(fit.ratio - ratio) < 1e-12);
  }
  for (const at of [66.151, 59.849]) {
    assert.equal(fitManualTiming([{ t: 0, at: 0 }, { t: 63, at }]).issue, "implausible");
  }
});

test("revised, out-of-order anchors fit the same line and nudge once", () => {
  const points = [{ t: 120, at: 129 }, { t: 0, at: 2 }, { t: 60, at: 62.6 }, { t: 120, at: 123.2 }];
  const fit = fitManualTiming(points, 0.25);
  assert.equal(fit.count, 3);
  assert.equal(fit.issue, null);
  assert.ok(Math.abs(fit.ratio - 1.01) < 1e-12);
  assert.ok(Math.abs(fit.offsetSec - 2.25) < 1e-12);
  assert.ok(fit.maxResidualSec < 1e-12);
});

test("an inverted pair of video clocks cannot hide in a small average error", () => {
  const points = [{ t: 0, at: 0.1 }, { t: 0.5, at: 0.05 }, { t: 100, at: 100 }];
  assert.equal(fitManualTiming(points).issue, "inconsistent");
});

test("bad timing inputs return finite invalid fits instead of throwing or propagating NaN", () => {
  for (const points of [null, [null], [{}], [{ t: 5, at: NaN }], [{ t: Infinity, at: 1 }]]) {
    const fit = fitManualTiming(points);
    assert.equal(fit.issue, "invalid");
    assert.ok(Number.isFinite(fit.offsetSec));
  }
  const fit = fitManualTiming([], Infinity);
  assert.equal(fit.issue, "invalid");
  assert.ok(Number.isFinite(fit.offsetSec));
});
