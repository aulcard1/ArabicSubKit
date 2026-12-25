import test from "node:test";
import assert from "node:assert/strict";
import { repairSubtitle } from "../dist/index.js";

const run = (source, format = "srt", options = {}) =>
  repairSubtitle(Buffer.from(source), { format, ...options });
const srt = "1\r\n00:00:01,000 --> 00:00:04,000\r\n";
const vtt = "WEBVTT\n\n";
const event = "[Events]\nFormat: Start,End,Text\nDialogue: ";
const rlm = "\u200f";

test("repair counts distinguish punctuation and removed markup from RLM", () => {
  const source = srt + "<i>جاء صديقنا\r\nهنا (علي) و(سامي<)/i></i>\r\n";
  const fixed = run(source);
  assert.equal(fixed.text, srt + "<i>جاء صديقنا\r\n" + rlm + "هنا (علي) و(سامي)</i>\r\n");
  assert.equal(fixed.marksAdded, 1);
  assert.equal(fixed.repairedLines, 1);
  const repeated = run(fixed.text);
  assert.equal(repeated.text, fixed.text);
  assert.equal(repeated.marksAdded + repeated.repairedLines, 0);
  assert.equal(run(source, "srt", { rtl: false }).text, source);
  assert.ok(run(srt + "هنا (علي<)/i></i>").text.endsWith("هنا (علي<)/i></i>"));
});

test("a short reversed name does not trigger edits to valid nested brackets", () => {
  for (const [raw, expected] of [["سامي)؟)", "(سامي)؟"], ["(صوت (سامي)؟)", "(صوت (سامي)؟)"]]) {
    const result = run(srt + raw);
    assert.equal(result.text, srt + rlm + expected);
    assert.equal(run(result.text).text, result.text);
  }
});

test("never shift part of a file when a numbered or unnumbered cue is glued to another", () => {
  for (const id of ["4\n", ""]) assert.throws(() =>
    run(srt + "حديث\n" + id + "00:00:05,000 --> 00:00:06,000\nرد", "srt", {shiftMs: 100}),
    /separator after cue 1/);
  assert.equal(run(srt + "من هنا --> هناك").cues, 1);
});

test("round real decimal reference points at the half millisecond boundary", () => {
  const result = run(srt.replace("01,000", "02,250") + "أين؟", "srt",
    {anchors: [{t: 2.2, at: 2.3}, {t: 62.2, at: 62.9}]});
  assert.match(result.text, /00:00:02,351 -->/);
});

test("bad JavaScript options fail before decoding", () => {
  for (const anchors of [null, {}, "1:1", [null], Array(101)]) {
    assert.throws(() => run(srt + "نعم", "srt", {anchors}), /reference/);
  }
  assert.throws(() => run(srt, "srt", {rtl: "false"}), /boolean/);
  assert.throws(() => run(srt, "srt", {encoding: ""}), /encoding/);
});

test("WebVTT settings, metadata and cue IDs are distinct even for reserved-looking words", () => {
  const metadata = vtt + "STYLE\n::cue { color: cyan; }\n\nREGION\nid:reg1\n\n" +
    "NOTE text\n00:03.000 --> 00:04.000\n<00:03.111>\n\n";
  for (const id of ["STYLE", "REGION", "WEBVTT", "NOTE1", "عنوان؟"]) {
    const src = metadata + id + "\n00:01.000 --> 00:02.000 align:start position:10%\nنعم؟";
    const result = run(src, "vtt", {shiftMs: 500});
    assert.equal(result.cues, 1);
    assert.equal(result.inlineTimestamps, 0);
    assert.equal(result.text, metadata + id + "\n00:01.500 --> 00:02.500 align:start position:10%\n" + rlm + "نعم؟");
  }
  assert.throws(() => run("WEBVTT\n00:01.000 --> 00:02.000\nنعم\n\n00:03.000 --> 00:04.000\nلا", "vtt"), /separator/);
});

test("WebVTT inline word timing follows shift and drift through an hour rollover", () => {
  const src = vtt + "59:59.000 --> 01:00:02.000 line:80%\n<v سامي>هنا <59:59.750>نحن <01:00:01.000>الآن";
  const result = run(src, "vtt", {shiftMs: 500});
  assert.equal(result.inlineTimestamps, 2);
  assert.equal(result.text, vtt + "59:59.500 --> 01:00:02.500 line:80%\n<v سامي>هنا <01:00:00.250>نحن <01:00:01.500>الآن");
  const drift = run(vtt + "00:00.000 --> 00:04.000\nأين <00:01.500>نحن", "vtt",
    {anchors: [{t: 0, at: 1}, {t: 100, at: 102}]});
  assert.match(drift.text, /<00:02\.515>/);
});

test("invalid or reversed inline time cannot escape a WebVTT cue", () => {
  for (const tags of ["<00:00.100>", "<00:03.000>", "<00:02.300><00:01.200>", "<00:60.000>"]) {
    assert.throws(() => run(vtt + "00:01.000 --> 00:03.000\nحوار" + tags, "vtt", {shiftMs: 50}), /inline/);
  }
});

for (const format of ["ass", "ssa"]) {
  test(format + " counts only real events and handles commas, reordered fields and unsorted layers", () => {
    const prefix = "[Script Info]\nDialogue: ignored\n [EVENTS] \n Format: End,Style,Start,Text\n";
    const suffix = "\n[Fonts]\nDialogue: ignored\n";
    const body = " Dialogue: 0:00:03.00,Default,0:00:01.00,هنا, نعم؟\n" +
      "Dialogue: 0:00:02.00,Default,0:00:00.00,{\\k20}لا!";
    const fixed = run(prefix + body + suffix, format);
    assert.equal(fixed.cues, 2);
    assert.equal(fixed.overlaps, null);
    assert.equal(fixed.text, prefix + body.replace("هنا,", rlm + "هنا,") + suffix);
    const defaultFields = "[Events]\nDialogue: 0,0:00:00.00,0:00:03.00,Default,,0,0,0,,";
    assert.equal(run(defaultFields + "أين؟", format).text, defaultFields + rlm + "أين؟");
  });

  test(format + " rejects malformed events instead of counting other sections", () => {
    assert.throws(() => run(event + "0:00:04.00,0:00:01.00,عكس", format), /range at line 3/);
    assert.throws(() => run(event + "0:00:01.00", format), /columns at line 3/);
    assert.throws(() => run("[Events]\n[Fonts]\nDialogue: fake", format), /No subtitle cues/);
    assert.throws(() => run("Dialogue: fake", format), /Missing ASS/);
  });
}

test("language signal considers dialogue, ignores notes, credits and tags, and never discards mixed tracks", () => {
  const track = lines => vtt + "NOTE مثال بالعربية\n\n" + lines.map((line, i) =>
    "اسم المقطع\n00:0" + i + ".000 --> 00:0" + (i + 1) + ".000\n<v نور>" + line).join("\n\n");
  for (const [lines, expected] of [
    [["ترجمة", "Where have you been?", "At home.", "Why?"], false],
    [["أين أنت؟", "قرب Main Street", "عند محطة القطار", "OK"], true],
    [["أجل"], null],
    [["2026", "١٢", "..."], null],
  ]) {
    const text = track(lines);
    const result = run(text, "vtt", {rtl: false});
    assert.equal(result.dialogue.likelyArabic, expected);
    assert.equal(result.text, text);
  }
});

test("preserve emoticons, leading blank lines and the original SRT newline format", () => {
  for (const line of [":( لا بأس", ":) نعم", "<i>:( لا بأس</i>"]) {
    for (const prefix of ["\n", " \t\r\n", "\r\n\r\n"]) {
      const text = prefix + srt + line;
      assert.equal(run(text).text, prefix + srt + rlm + line);
    }
  }
});

test("a growing five to seventeen second delay is not a constant offset", () => {
  const anchors = [{t: 0, at: 5}, {t: 1200, at: 1217}];
  const source = "1\n00:10:00,000 --> 00:10:01,000\nمرحبا";
  assert.match(run(source, "srt", {anchors}).text, /00:10:11,000 --> 00:10:12,010/);
  assert.throws(() => run(source, "srt", {anchors: [...anchors, {t: 600, at: 605}]}), /inconsistent/);
});

test("the reading report follows edited times and omits dialogue from JSON summaries", () => {
  const src = "1\n00:00:00,000 --> 00:00:01,000\n" + "بَ".repeat(21);
  assert.equal(run(src).readability.fast, 1);
  const {text, ...summary} = run(src, "srt", {anchors: [{t: 0, at: 1}, {t: 100, at: 106}]});
  assert.equal(summary.readability.fast, 0);
  assert.match(text, /00:00:01,000 --> 00:00:02,050/);
  assert.ok(!JSON.stringify(summary).includes("بَ"));
  assert.equal(run(src, "srt", {readability: {maxCps: 21}}).readability.flagged, 0);
});

test("drawings and WebVTT notes cannot trigger reading warnings or change example numbers", () => {
  const ass = event + "0:00:01.00,0:00:02.00,{\\p1}m 0 0 l 20 0 20 20 0 20\n" +
    "Dialogue: 0:00:01.00,0:00:02.00,سطر\\Nثان\\Nثالث";
  const {readability} = run(ass, "ass");
  assert.equal(readability.checked, 1);
  assert.equal(readability.examples[0].cue, 2);
  assert.equal(readability.crowded, 1);
  const result = run(vtt + "NOTE\n00:01.000 --> 00:01.100\nنص طويل\n\n00:02.000 --> 00:02.500\nأين؟", "vtt");
  assert.equal(result.readability.checked, 1);
  assert.equal(result.readability.flagged, 0);
});
