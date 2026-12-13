import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { decodeSubtitle, directionalSubtitleLine, repairSubtitle, fitManualTiming,
  normalizeSrtCueSeparators, MAX_BYTES } from "../dist/index.js";

const encode = s => new TextEncoder().encode(s);
const header = "1\n00:00:01,250 --> 00:00:03,500\n";
const line = "أين أنت الآن؟";
const sample = header + line + "\n";
const fix = (s, options = {}) => repairSubtitle(encode(s), { format: "srt", ...options });
function legacy(text, encoding) {
  const decoder = new TextDecoder(encoding);
  const table = new Map(Array.from({ length: 256 }, (_, i) => [decoder.decode(Uint8Array.of(i)), i]));
  return Uint8Array.from([...text].map(ch => {
    assert.ok(table.has(ch));
    return table.get(ch);
  }));
}

for (const encoding of ["windows-1256", "iso-8859-6"]) {
  for (const message of ["السلام عليكم يا عالم", "هذا هو العالم الذي أنا فيه الآن"]) {
    test(encoding + " auto detection · " + message, () => {
      const raw = header + message;
      const result = repairSubtitle(legacy(raw, encoding), { format: "srt" });
      assert.equal(result.encoding, encoding);
      assert.equal(result.text, raw);
    });
  }
}
for (const encoding of ["utf-16le", "utf-16be"]) {
  test(encoding + " BOM wins over stale hints", () => {
    const bytes = Buffer.from("\uFEFF" + sample, "utf16le");
    if (encoding === "utf-16be") bytes.swap16();
    const result = decodeSubtitle(bytes, { encoding: "windows-1256" });
    assert.equal(result.encoding, encoding);
    assert.equal(result.text, sample);
  });
}
test("UTF-8 wins over stale hints", () => {
  assert.equal(fix(sample, { encoding: "iso-8859-6" }).encoding, "utf-8");
});
test("ambiguous legacy text requires human review", () => {
  const bytes = Uint8Array.from([...encode(header), 0xe5, 10]);
  assert.throws(() => repairSubtitle(bytes, { format: "srt" }), /ambiguous/);
  assert.equal(repairSubtitle(bytes, { format: "srt", encoding: "windows-1256" }).encoding, "windows-1256");
});
test("corruption is reported", () => {
  for (const char of ["\u0000", "\ufffd"]) assert.throws(() => fix(sample + char), /Unsafe/);
});
test("direction changes are idempotent", () => {
  const result = fix(sample);
  assert.equal(result.marksAdded, 1);
  assert.equal(fix(result.text).text, result.text);
  assert.equal(fix(sample, { rtl: false }).text, sample);
});
for (const input of ["- أين أنت؟", "الوقت 12:30، نذهب؟", "<i>أهلاً!</i>", "Sam، هل وصلت؟"]) {
  test("preserves logical order · " + input, () => assert.equal(directionalSubtitleLine(input), "\u200f" + input));
}
test("existing direction controls are preserved", () => {
  for (const input of ["\u200e" + line, "Hi 2026!", "123", "سلام"])
    assert.equal(directionalSubtitleLine(input), input);
});
test("consecutive SRT blocks with omitted separator", () => {
  const input = sample + "2\n00:00:04,000 --> 00:00:05,000\nنعم\n";
  const result = fix(input.replaceAll("\n", "\r\n"));
  assert.equal(result.cues, 2);
  assert.equal(result.separatorsFixed, true);
  assert.match(result.text, /\r\n\r\n2\r\n/);
});
test("numbers in dialogue are untouched", () => {
  assert.equal(normalizeSrtCueSeparators(sample + "2\n2026"), sample + "2\n2026");
});
test("overlap detection retains both captions", () => {
  const result = fix(sample + "\n2\n00:00:02,500 --> 00:00:05,000\nنعم\n");
  assert.equal(result.overlaps, 1);
  assert.match(result.text, /نعم/);
});
test("VTT settings, notes and identifiers stay intact", () => {
  const mime = "WEBVTT\n\nNOTE\n00:01.000 --> 00:02.000\nأين؟\n\ncaption-1\n";
  const result = fix(mime + "00:01.000 --> 00:02.000 align:end\n" + line, { format: "vtt", shiftMs: 500 });
  assert.equal(result.text, mime + "00:01.500 --> 00:02.500 align:end\n\u200f" + line);
});
test("VTT shift across the hour boundary", () => {
  assert.match(fix("WEBVTT\n\n59:59.000 --> 59:59.999\n" + line, { format: "vtt", shiftMs: 1000 }).text,
    /01:00:00\.000 --> 01:00:00\.999/);
});
for (const format of ["ass", "ssa"]) {
  test(format + " retains drawings and karaoke", () => {
    const prefix = "[Events]\nFormat: Start, End, Text\nDialogue: 0:00:00.00,0:00:01.00,";
    for (const tag of ["{\\p1}", "{\\k50}"]) assert.equal(fix(prefix + tag + line, { format }).marksAdded, 0);
    assert.equal(fix(prefix + line + "\\N" + line, { format }).marksAdded, 2);
    assert.throws(() => fix(prefix + line, { format, shiftMs: 500 }), /Timing edits/);
  });
}
test("anchor drift correction changes timestamps", () => {
  const anchors = [{t: 0, at: 1}, {t: 100, at: 102}];
  assert.match(fix(sample, { anchors }).text, /00:00:02,263 --> 00:00:04,535/);
});
test("bad anchors do not silently change speed", () => {
  for (const anchors of [[{t: 0, at: 0}, {t: 50, at: 52}], [{t: 0, at: 0}, {t: 100, at: 130}],
    [{t: -1, at: 0}], [{t: 0, at: 0}, {t: 100, at: 105}, {t: 200, at: 201}]])
    assert.throws(() => fix(sample, { anchors }), /references/);
});
test("revised anchor wins", () => {
  assert.equal(fitManualTiming([{t: 10, at: 11}, {t: 10, at: 12}]).offsetSec, 2);
});
test("negative shifts never silently clip a cue", () => {
  assert.throws(() => fix(sample, { shiftMs: -1251 }), /Invalid range/);
  assert.match(fix(sample, { shiftMs: -1250 }).text, /00:00:00,000/);
});
test("rejects empty, unsupported and oversized inputs", () => {
  assert.throws(() => fix(""));
  assert.throws(() => fix("plain text"));
  assert.throws(() => fix(sample, { format: "sub" }));
  assert.throws(() => repairSubtitle(new Uint8Array(MAX_BYTES + 1), { format: "srt" }));
});
test("offline bundle runs its example and creates a download", async () => {
  const html = readFileSync("ArabicSubKit.html", "utf8");
  const nodes = new Map();
  const document = {getElementById(id) {
    if (!nodes.has(id)) nodes.set(id, {removeAttribute() {}, dataset: {}, checked: true, valueAsNumber: 0});
    return nodes.get(id);
  }};
  runInNewContext(html.match(/<script>([\s\S]+)<\/script>/)[1],
    { document, File, Blob, URL, TextDecoder, Uint8Array });
  await nodes.get("example").onclick();
  assert.equal(nodes.get("save").hidden, false);
  assert.match(nodes.get("after").textContent, /\u200f/);
  assert.equal(nodes.get("save").download, "demo.ar.srt");
  URL.revokeObjectURL(nodes.get("save").href);
});
