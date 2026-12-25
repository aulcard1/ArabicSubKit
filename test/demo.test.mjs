import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync("ArabicSubKit.html", "utf8");
function demo() {
  const nodes = {}, downloads = new Map();
  let seq = 0;
  const URL = {
    createObjectURL(blob) { const url = "blob:" + ++seq; downloads.set(url, blob); return url; },
    revokeObjectURL(url) { downloads.delete(url); },
  };
  const document = {getElementById(id) {
    assert.ok(html.includes('id="' + id + '"'), "missing element " + id);
    return nodes[id] ??= {
      dataset: {}, checked: id === "rtl", value: "",
      get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); },
      removeAttribute(key) { delete this[key]; },
    };
  }};
  runInNewContext(html.match(/<script>([\s\S]+)<\/script>/)[1], {
    document, File, Blob, URL, TextDecoder, Uint8Array,
  });
  function drop(file) {
    return nodes.drop.ondrop({preventDefault() {}, dataTransfer: {files: [file]}});
  }
  function sync(t, at, t2, at2) {
    nodes.drift.checked = true;
    Object.entries({t1: t, at1: at, t2, at2}).forEach(([key, value]) => { nodes[key].value = value; });
    nodes.drift.oninput();
  }
  return {nodes, downloads, drop, sync};
}

test("demo applies drift and shift to the download and preserves the input preview", async () => {
  const {nodes, downloads, drop, sync} = demo();
  const text = "WEBVTT\n\n00:10.000 --> 00:12.000\n.مرحبًا\n\n02:10.000 --> 02:11.000\nنعم";
  await drop(new File([text], "مشهد.VTT"));
  nodes.shift.value = 250;
  sync(10, 10.5, 130, 131);
  assert.equal(nodes.before.textContent, text);
  assert.match(nodes.after.textContent, /00:10\.750/);
  assert.match(nodes.after.textContent, /02:11\.250/);
  assert.match(nodes.status.textContent, /السطور المُصلحة 1/);
  assert.equal(nodes.save.download, "مشهد.ar.vtt");
  assert.equal(downloads.size, 1);
  assert.equal(await downloads.get(nodes.save.href).text(), nodes.after.textContent);
});

test("demo removes stale downloads for missing, reversed, nearby or implausible reference times", async () => {
  const {nodes, downloads, sync} = demo();
  await nodes.example.onclick();
  for (const [refs, reason] of [
    [[0, 0, 60, ""], /الأوقات الأربعة/], [[0, 0, 0, 10], /بعد الأولى/],
    [[0, 1, 60, 0], /بعد الأولى/], [[0, 0, 59, 59], /٦٠ ثانية/], [[0, 0, 60, 90], /٥٪/],
  ]) {
    sync(...refs);
    assert.equal(nodes.sync.hidden, false);
    assert.equal(nodes.save.hidden, true);
    assert.equal(nodes.save.href, undefined);
    assert.equal(downloads.size, 0);
    assert.match(nodes.status.textContent, reason);
  }
  nodes.drift.checked = false;
  nodes.drift.oninput();
  assert.equal(nodes.sync.hidden, true);
  assert.equal(nodes.save.hidden, false);
});

test("demo resets all timing options when switching files and disables timing for ASS/SSA", async () => {
  const {nodes, drop, sync} = demo();
  const ass = "[Events]\nFormat: Start, End, Text\nDialogue: 0:00:01.00,0:00:02.00,أهلاً!";
  for (const ext of ["ass", "ssa"]) {
    await nodes.example.onclick();
    nodes.shift.value = 500;
    sync(0, 1, 100, 102);
    await drop(new File([ass], "clip." + ext));
    assert.equal(nodes.drift.disabled, true);
    assert.equal(nodes.shift.disabled, true);
    assert.equal(nodes.sync.hidden, true);
    assert.equal(nodes.t1.value, "");
    assert.equal(nodes.save.hidden, false);
    assert.match(nodes.after.textContent, /0:00:01\.00,0:00:02\.00/);
  }
});

test("demo warns for a foreign track without relabelling it as Arabic", async () => {
  const {nodes, drop} = demo();
  const text = [1, 2, 3].map(i => i + "\n00:0" + i + ",000 --> 00:0" + (i + 1) + ",000\nHello world").join("\n\n");
  await drop(new File([text], "eng.srt"));
  assert.equal(nodes.warning.hidden, false);
  assert.equal(nodes.save.download, "eng.fixed.srt");
  await nodes.example.onclick();
  assert.equal(nodes.warning.hidden, true);
});

test("demo rejects an unsafe decode in Arabic and ignores superseded file reads", async () => {
  const {nodes, drop, downloads} = demo();
  let finish;
  const first = drop({name: "slow.srt", size: 5, arrayBuffer: () => new Promise(resolve => { finish = resolve; })});
  await drop(new File(["1\n00:00:01,000 --> 00:00:02,000\nس\u0000لام"], "bad.srt"));
  finish(new ArrayBuffer(5));
  await first;
  assert.equal(nodes.filename.textContent, "bad.srt");
  assert.equal(downloads.size, 0);
  assert.match(nodes.status.textContent, /أحرف تالفة/);
});

test("checkpoint validates a linear correction without changing it or leaking stale output", async () => {
  const {nodes, downloads, sync} = demo();
  await nodes.example.onclick();
  sync(0, 5, 1200, 1217);
  const expected = await downloads.get(nodes.save.href).text();
  nodes.testT.value = "600";
  nodes.testAt.value = "605";
  nodes.testT.oninput();
  assert.equal(nodes.save.hidden, true);
  assert.match(nodes.status.textContent, /المونتاج/);
  assert.equal(nodes.report.hidden, true);
  nodes.testAt.value = "611";
  nodes.testAt.oninput();
  assert.match(nodes.status.textContent, /نجح التحقق/);
  assert.equal(await downloads.get(nodes.save.href).text(), expected);
});

test("the reading threshold changes the review list without rewriting text", async () => {
  const {nodes, drop, downloads} = demo();
  const text = "1\n00:00:00,000 --> 00:00:01,000\n" + "مَ".repeat(19);
  await drop(new File([text], "book.srt"));
  assert.match(nodes.readingTitle.textContent, /0 من 1/);
  nodes.speed.value = "17";
  nodes.speed.oninput();
  assert.match(nodes.readingTitle.textContent, /1 من 1/);
  assert.match(nodes.reading.textContent, /19\.0/);
  assert.equal(await downloads.get(nodes.save.href).text(), text);
});
