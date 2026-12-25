#!/usr/bin/env node
import { constants, open, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { repairSubtitle, MAX_BYTES } from "../dist/index.js";

const help = `arabicsubkit INPUT [-o NEW_FILE] [--shift MS] [--no-rtl]
              [--encoding windows-1256|iso-8859-6] [--anchor T:AT ...]
Inspect by default. Write UTF-8 only with -o. Existing files are never replaced.
Anchor times are seconds. SRT and WebVTT support timing changes.
Use --shift -250 to move captions earlier. Only --anchor may be repeated.
Example: arabicsubkit examples/demo.srt --shift 250 -o result.srt`;

function normalizeShift(args) {
  // Node rejects a separate option value beginning with a dash. Respect "--"
  // so that a bare filename after it can never turn into an option.
  const normalized = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--") return normalized.concat(args.slice(i));
    if (args[i] === "--shift" && /^-\d/.test(args[i + 1]))
      normalized.push("--shift=" + args[++i]);
    else normalized.push(args[i]);
  }
  return normalized;
}

async function readInput(file) {
  const handle = await open(file, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await handle.stat();
    if (!info.isFile() || !info.size || info.size > MAX_BYTES)
      throw new Error("Choose a nonempty regular file up to 2 MiB.");
    // Bound reads even if the file grows after stat. Refuse a partial snapshot.
    const bytes = new Uint8Array(info.size + 1);
    let count = 0;
    while (count < bytes.length) {
      const { bytesRead } = await handle.read(bytes, count, bytes.length - count);
      if (!bytesRead) break;
      count += bytesRead;
    }
    if (count !== info.size) throw new Error("Input size changed while reading. Try again.");
    return bytes.subarray(0, count);
  } finally { await handle.close(); }
}

async function run() {
  const { positionals, values, tokens } = parseArgs({
    args: normalizeShift(process.argv.slice(2)), tokens: true, allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" }, output: { type: "string", short: "o" },
      shift: { type: "string" }, encoding: { type: "string" }, "no-rtl": { type: "boolean" },
      anchor: { type: "string", multiple: true },
    },
  });
  if (values.help) return console.log(help);
  const seen = new Set();
  for (const token of tokens) {
    if (token.kind !== "option" || token.name === "anchor") continue;
    if (seen.has(token.name)) throw new Error("Specify --" + token.name + " only once.");
    seen.add(token.name);
  }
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
  const bytes = await readInput(file);
  const { text, ...summary } = repairSubtitle(bytes, { format, anchors, shiftMs: Number(values.shift ?? 0),
    encoding: values.encoding, rtl: !values["no-rtl"] });
  if (values.output) await writeFile(values.output, text, { encoding: "utf8", flag: "wx" });
  console.log(JSON.stringify({ ...summary, output: values.output ?? null }, null, 2));
}

run().catch(error => {
  console.error(error.code === "EEXIST" ? "Output exists. Choose a new filename." : error.message);
  process.exitCode = 1;
});
