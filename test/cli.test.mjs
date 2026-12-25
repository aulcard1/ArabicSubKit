import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cli = (...args) => spawnSync(process.execPath, ["bin/cli.mjs", ...args], {encoding: "utf8"});
const run = (...args) => cli("examples/demo.srt", ...args);
test("inspect without writing", () => {
  const { stdout } = run();
  assert.equal(JSON.parse(stdout).output, null);
  assert.equal(JSON.parse(stdout).overlaps, 1);
});
test("writes once to a new path and refuses overwrite", t => {
  const dir = mkdtempSync(join(tmpdir(), "arabicsubkit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const out = join(dir, "ترجمة.srt");
  const result = run("-o", out, "--shift=-250");
  assert.equal(result.status, 0, result.stderr);
  const text = readFileSync(out, "utf8");
  assert.match(text, /00:00:01,000/);
  assert.equal(run("-o", out).status, 1);
  const inPlace = cli(out, "-o", out, "--shift", "500");
  assert.equal(inPlace.status, 1);
  assert.match(inPlace.stderr, /Output exists/);
  assert.equal(readFileSync(out, "utf8"), text);
});
test("wrong extension, invalid shift and malformed anchor exit with errors", () => {
  assert.equal(run("-o", "unexpected.vtt").status, 1);
  assert.equal(run("--shift", "abc").status, 1);
  assert.equal(run("--anchor", "123").status, 1);
});

test("both negative shift spellings work and -- still ends options", () => {
  const result = run("--shift", "-250");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).timing.offsetSec, -0.25);
  assert.equal(result.stdout, run("--shift=-250").stdout);
  assert.equal(result.stdout, cli("--shift", "-250", "--", "examples/demo.srt").stdout);
  assert.match(run("--shift", "-0.5").stderr, /integer milliseconds/);
});

test("rejects duplicate scalar options before writing, but accepts multiple anchors", t => {
  const dir = mkdtempSync(join(tmpdir(), "arabicsubkit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const a = join(dir, "a.srt"), b = join(dir, "b.srt");
  for (const args of [
    ["-o", a, "--output", b], ["--shift=0", "--shift", "-5"],
    ["--encoding", "windows-1256", "--encoding=iso-8859-6"],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /only once/);
  }
  assert.equal(existsSync(a) || existsSync(b), false);
  const result = run("--anchor", "0:0", "--anchor", "65:65.65");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).timing.count, 2);
});

test("invalid hints, empty or oversized inputs never produce output", t => {
  const dir = mkdtempSync(join(tmpdir(), "arabicsubkit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "input.srt"), output = join(dir, "output.srt");
  assert.equal(run("--encoding=utf-32", "-o", output).status, 1);
  for (const size of [0, 2 * 1024 * 1024 + 1]) {
    writeFileSync(input, Buffer.alloc(size));
    const result = cli(input, "-o", output);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /nonempty regular file/);
  }
  assert.equal(existsSync(output), false);
});
