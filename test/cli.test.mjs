import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (...args) => spawnSync(process.execPath, ["bin/cli.mjs", "examples/demo.srt", ...args], {encoding: "utf8"});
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
  assert.equal(readFileSync(out, "utf8"), text);
});
test("wrong extension, invalid shift and malformed anchor exit with errors", () => {
  assert.equal(run("-o", "unexpected.vtt").status, 1);
  assert.equal(run("--shift", "abc").status, 1);
  assert.equal(run("--anchor", "123").status, 1);
});
