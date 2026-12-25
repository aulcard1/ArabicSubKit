import test from "node:test";
import assert from "node:assert/strict";
import { decodeSubtitle } from "../dist/encoding.js";

const header = "1\n00:00:01,000 --> 00:00:02,000\n";

for (const encoding of ["utf-16le", "utf-16be"]) {
  test(encoding + " without a BOM uses subtitle structure, even with a stale hint", () => {
    // Every byte is legal standalone UTF-8, but decoding it as UTF-8 produces NULs.
    const text = header + "هل أنت هنا؟";
    const bytes = Buffer.from(text, "utf16le");
    if (encoding === "utf-16be") bytes.swap16();
    const decoded = decodeSubtitle(bytes, { encoding: "windows-1256" });
    assert.equal(decoded.encoding, encoding);
    assert.equal(decoded.healthy, true);
    assert.equal(decoded.text, text);
    assert.equal(decoded.diagnostics.some(d => d.code === "bom-detected"), false);
    assert.equal(decodeSubtitle(bytes.subarray(0, -1)).healthy, false);
  });
}

test("NULs without subtitle timing do not trigger blanket UTF-16 guessing", () => {
  assert.equal(decodeSubtitle(Buffer.from("abcdefghijk", "utf16le")).healthy, false);
  assert.equal(decodeSubtitle(Buffer.from(header + "سلام\0")).healthy, false);
});

test("Unicode text with real accents is not classified as mojibake", () => {
  const text = header + "Le théâtre d'Østfold, déjà vu ?";
  for (const bytes of [Buffer.from(text), Buffer.from("\uFEFF" + text, "utf16le")]) {
    const decoded = decodeSubtitle(bytes);
    assert.equal(decoded.healthy, true);
    assert.equal(decoded.candidates[0].mojibakeCount, 0);
    assert.equal(decoded.text, text);
  }
});

test("damaged UTF-8 Arabic cannot be silently reinterpreted as a legacy encoding", () => {
  const broken = Buffer.concat([Buffer.from(header + "سلام"), Buffer.of(0xff)]);
  const decoded = decodeSubtitle(broken);
  assert.equal(decoded.healthy, false);
  assert.ok(decoded.diagnostics.some(d => d.code === "invalid-utf8"));
  assert.ok(decoded.diagnostics.some(d => d.code === "low-decode-health"));
});

test("Arabic saved twice through CP1256 is detected without mistaking normal punctuation", () => {
  const raw = Buffer.from(header + "سلام عليكم ورحمة الله وبركاته");
  const garbled = new TextDecoder("windows-1256").decode(raw);
  const result = decodeSubtitle(Buffer.from(garbled));
  assert.equal(result.healthy, false);
  assert.ok(result.candidates[0].mojibakeCount > 0);
  assert.equal(decodeSubtitle(Buffer.from(header + "انتظر فقط، أنا هنا")).healthy, true);
});

test("unavailable encoding hints cannot disable ambiguous legacy checks", () => {
  const bytes = Buffer.concat([Buffer.from(header), Buffer.of(0xe5, 10)]);
  const decoded = decodeSubtitle(bytes, { encoding: "no-such-encoding" });
  assert.equal(decoded.healthy, false);
  assert.ok(decoded.diagnostics.some(d => d.code === "declared-encoding-unavailable"));
  assert.ok(decoded.diagnostics.some(d => d.code === "ambiguous-legacy-encoding"));
});

test("short WebVTT times count and Arabic digits do not inflate letter ratios", () => {
  const bytes = Buffer.from("WEBVTT\n\n00:01.000 --> 00:02.000\nأنت ١٢٣٤٥٦٧٨٩");
  const [candidate] = decodeSubtitle(bytes).candidates;
  assert.equal(candidate.timestampCount, 1);
  assert.equal(candidate.arabicRatio, 3 / 9);
});

test("short ambiguous Arabic words require a hint instead of a misleading lexical guess", () => {
  for (const [word, encoding, hex] of [
    ["انتظر", "windows-1256", "c7e4cad9d1"],
    ["هيا", "windows-1256", "e5edc7"],
    ["شكرا", "iso-8859-6", "d4e3d1c7"],
  ]) {
    const bytes = Buffer.concat([Buffer.from(header), Buffer.from(hex, "hex")]);
    const guess = decodeSubtitle(bytes);
    assert.equal(guess.healthy, false);
    assert.ok(guess.diagnostics.some(d => d.code === "ambiguous-legacy-encoding"));
    const styled = Buffer.concat([Buffer.from("WEBVTT\n\n00:01.000 --> 00:02.000\n<i>"),
      Buffer.from(hex, "hex"), Buffer.from("</i>")]);
    const preview = decodeSubtitle(styled);
    if (preview.healthy) assert.ok(preview.text.endsWith("<i>" + word + "</i>"));
    else assert.ok(preview.diagnostics.some(d => d.code === "ambiguous-legacy-encoding"));
    const manual = decodeSubtitle(bytes, { encoding });
    assert.equal(manual.healthy, true);
    assert.equal(manual.text, header + word);
    assert.equal(manual.encoding, encoding);
    const bom = decodeSubtitle(Buffer.from("\uFEFF" + header + word), { encoding });
    assert.equal(bom.encoding, "utf-8");
    assert.equal(bom.healthy, true);
    assert.equal(bom.text, header + word);
  }
});

test("unambiguous short words and longer legacy subtitles retain automatic decoding", () => {
  for (const [word, hex] of [["شكرا", "d4dfd1c7"], ["مرحبا", "e3d1cdc8c7"], ["يا أحمد", "edc720c3cde3cf"]]) {
    const bytes = Buffer.concat([Buffer.from(header), Buffer.from(hex, "hex")]);
    const result = decodeSubtitle(bytes);
    assert.equal(result.healthy, true);
    assert.equal(result.encoding, "windows-1256");
    assert.equal(result.text, header + word);
  }
});
