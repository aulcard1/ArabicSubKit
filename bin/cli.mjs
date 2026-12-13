#!/usr/bin/env node
import { open, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { repairSubtitle, MAX_BYTES } from "../dist/index.js";

const help = `arabicsubkit INPUT [-o NEW_FILE] [--shift MS] [--no-rtl]
              [--encoding windows-1256|iso-8859-6] [--anchor T:AT ...]
Inspect by default. Write UTF-8 only with -o. Existing files are never replaced.
Anchor times are seconds. SRT and WebVTT support timing changes.
Example: arabicsubkit examples/demo.srt --shift 250 -o result.srt`;

async function run() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    help: { type: "boolean", short: "h" }, output: { type: "string", short: "o" },
    shift: { type: "string" }, encoding: { type: "string" }, "no-rtl": { type: "boolean" },
    anchor: { type: "string", multiple: true },
  } });
  if (values.help) return console.log(help);
  if (positionals.length !== 1) throw new Error(help);
  const [file] = positionals;
  const format = extname(file).slice(1).toLowerCase();
  if (values.output !== undefined && extname(values.output).toLowerCase() !== "." + format)
    throw new Error("Use the same file extension for input and output.");
  if (values.shift !== undefined && !/^-?\d+$/.test(values.shift))
    throw new Error("Expected integer milliseconds, e.g. --shift=-250");
  const anchors = (values.anchor ?? []).map(pair => {
    if (!/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(pair)) throw new Error("Use --anchor 10:10.5");
    const [t, at] = pair.split(":").map(Number);
    return { t, at };
  });
  const handle = await open(file, "r");
  let bytes;
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_BYTES) throw new Error("Choose a file up to 2 MiB.");
    bytes = await handle.readFile();
  } finally { await handle.close(); }
  const { text, ...summary } = repairSubtitle(bytes, { format, anchors, shiftMs: Number(values.shift ?? 0),
    encoding: values.encoding, rtl: !values["no-rtl"] });
  if (values.output) await writeFile(values.output, text, { encoding: "utf8", flag: "wx" });
  console.log(JSON.stringify({ ...summary, output: values.output ?? null }, null, 2));
}

run().catch(error => {
  console.error(error.code === "EEXIST" ? "Output exists. Choose a new filename." : error.message);
  process.exitCode = 1;
});
