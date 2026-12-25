import test from "node:test";
import assert from "node:assert/strict";
import { createReadabilityInspector } from "../dist/readability.js";

test("default limits are inclusive and combined warnings count each cue once", () => {
  const inspect = createReadabilityInspector();
  inspect.add("س".repeat(20), 0, 1000);
  inspect.add("س".repeat(42) + "\nنعم", 1000, 4000);
  inspect.add("س".repeat(21), 4000, 5000);
  inspect.add("س".repeat(43), 5000, 8000);
  inspect.add("س".repeat(43) + "\r\nس\r\nص", 8000, 9000);
  const {examples, ...counts} = inspect.summary();
  assert.deepEqual(counts, {checked: 5, fast: 2, long: 2, crowded: 1, flagged: 3});
  assert.deepEqual(examples.map(item => item.cue), [3, 4, 5]);
  assert.deepEqual(examples[2], {cue: 5, startMs: 8000, cps: 45, longestLine: 43, lines: 3});
});

test("Arabic marks, isolates, VTT timestamps and voices do not inflate reading speed", () => {
  const inspect = createReadabilityInspector({maxCps: 4});
  for (const payload of [
    "مرحبا", "\u200f<i>مَرْحَبًا</i>", "<v اسم><c.red>مَرْ<00:00:01.080>حَبًا</c>",
    "\u2067مر<00:01.100>حبا\u2069", "&rlm;مرحب&#x627;&#x064B;",
  ]) inspect.add(payload, 1000, 2000);
  assert.deepEqual(inspect.summary().examples.map(e => e.cps), [5, 5, 5, 5, 5]);
});

test("ASS and SSA count visible dialogue and keep source numbering across excluded events", () => {
  const inspect = createReadabilityInspector({maxLines: 1});
  inspect.add("{\\p1}m 0 0 l 10 10{\\p0}", 0, 1000, true);
  inspect.add("{\\pos(0,100)}", 0, 1000, true);
  inspect.add("{\\i1}يا\\hهلا{\\i0}\\N{\\k10}هنا", 1000, 2000, true);
  inspect.add("{تعليق}س\\nص", 3000, 4000, true);
  assert.deepEqual(inspect.summary(), {checked: 2, fast: 0, long: 0, crowded: 2, flagged: 2, examples: [
    {cue: 3, startMs: 1000, cps: 9, longestLine: 6, lines: 2},
    {cue: 4, startMs: 3000, cps: 2, longestLine: 1, lines: 2},
  ]});
});

test("HTML entities, emoji clusters, explicit breaks and configurable limits", () => {
  const inspect = createReadabilityInspector({maxCps: 17, maxLineLength: 4, maxLines: 1});
  inspect.add("  س&nbsp;&amp;  <br>👨‍👩‍👦🇸🇦&lt;x&gt;", 0, 500);
  inspect.add("ب".repeat(18), 1000, 2000);
  assert.deepEqual(inspect.summary().examples[0], {cue: 1, startMs: 0, cps: 16, longestLine: 5, lines: 2});
  assert.equal(inspect.summary().fast, 1);
});

test("examples are bounded, independent and contain no text", () => {
  const inspect = createReadabilityInspector();
  const phrase = "سطر لا ينبغي نشره";
  const before = inspect.summary();
  for (let i = 0; i < 21; i++) inspect.add(phrase, i * 1000, i * 1000 + 100);
  assert.equal(before.examples.length, 0);
  const report = inspect.summary();
  assert.equal(report.flagged, 21);
  assert.equal(report.examples.length, 10);
  assert.equal(JSON.stringify(report).includes(phrase), false);
  report.examples[0].cue = 42;
  assert.equal(inspect.summary().examples[0].cue, 1);
});

test("invalid limits and zero-length time windows are rejected", () => {
  for (const options of [{maxCps: Infinity}, {maxCps: 0}, {maxLines: 1.3}, {maxLineLength: -1}])
    assert.throws(() => createReadabilityInspector(options), /positive/);
  const inspect = createReadabilityInspector();
  for (const [a, b] of [[0, 0], [NaN, 50], [-1, 500], [0, Infinity]])
    assert.throws(() => inspect.add("س", a, b), /time interval/);
});
