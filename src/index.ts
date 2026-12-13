import { decodeSubtitle } from "./encoding.js";
import { normalizeSubtitleDirection } from "./direction.js";
import { normalizeSrtCueSeparators } from "./separators.js";
import { fitManualTiming, type ManualTimingPoint } from "./timing.js";

export * from "./encoding.js";
export * from "./direction.js";
export * from "./timing.js";
export { normalizeSrtCueSeparators };

export type Format = "srt" | "vtt" | "ass" | "ssa";
export interface RepairOptions {
  format: Format;
  encoding?: "windows-1256" | "iso-8859-6";
  rtl?: boolean;
  shiftMs?: number;
  /** Reference points in seconds, from subtitle time t to video time at. */
  anchors?: ManualTimingPoint[];
}

export const MAX_BYTES = 2 * 1024 * 1024;
const clock = /^(?:(\d{1,5}):)?([0-5]\d):([0-5]\d)([.,])(\d{1,3})$/;
const range = /^([ \t]*)([\d:.,]+)([ \t]*-->[ \t]*)([\d:.,]+)([ \t].*)?$/;

function milliseconds(mark: string) {
  const parts = mark.match(clock);
  if (!parts) throw new Error("Invalid timestamp: " + mark.slice(0, 32));
  return ((Number(parts[1] ?? 0) * 60 + Number(parts[2])) * 60 +
    Number(parts[3])) * 1000 + Number(parts[5].padEnd(3, "0"));
}

function timestamp(ms: number, original: string) {
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(ms / 3600000);
  const prefix = hours || original.split(":").length === 3 ? two(hours) + ":" : "";
  return prefix + two(Math.floor(ms / 60000) % 60) + ":" + two(Math.floor(ms / 1000) % 60)
    + (original.includes(",") ? "," : ".") + String(ms % 1000).padStart(3, "0");
}

/** Reject uncertain decodes and invalid time ranges before emitting a file. */
export function repairSubtitle(bytes: Uint8Array, options: RepairOptions) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_BYTES)
    throw new Error("Expected a nonempty subtitle file up to 2 MiB.");
  const { format, encoding, rtl = true, shiftMs = 0, anchors = [] } = options;
  if (!["srt", "vtt", "ass", "ssa"].includes(format)) throw new Error("Unsupported format.");
  if (encoding && !["windows-1256", "iso-8859-6"].includes(encoding))
    throw new Error("Unsupported encoding hint.");
  if (!Number.isSafeInteger(shiftMs) || Math.abs(shiftMs) > 86400000)
    throw new Error("Use an integer shift within one day.");
  const styled = format === "ass" || format === "ssa";
  if (styled && (shiftMs || anchors.length)) throw new Error("Timing edits require SRT or WebVTT.");
  if (anchors.length > 100) throw new Error("Use at most 100 reference points.");
  const fit = fitManualTiming(anchors, shiftMs / 1000);
  if (fit.issue) throw new Error("Check timing references: " + fit.issue);
  const decoded = decodeSubtitle(bytes, { lang: "ar", encoding });
  if (!decoded.healthy) throw new Error("Unsafe decode: " +
    decoded.diagnostics.map(item => item.code).join(", "));
  const source = decoded.text.replace(/\r(?!\n)/g, "\n");
  let text = format === "srt" ? normalizeSrtCueSeparators(source) : source;
  const separatorsFixed = text !== source;
  let cues = 0;
  let overlaps = 0;
  let lastEnd = -1;
  let lastStart = -1;
  if (styled) {
    if (!/^\[Events\]/im.test(text)) throw new Error("Missing ASS/SSA events.");
    cues = text.match(/^Dialogue:/gim)?.length ?? 0;
  } else {
    if (format === "vtt" && !/^WEBVTT(?:\s|$)/.test(text)) throw new Error("Missing WEBVTT header.");
    // Inspect only the timestamp line of each block. Notes and cue payloads may contain arrows.
    text = text.split(/(\r?\n(?:[ \t]*\r?\n)+)/).map((block, i) => {
      if (i % 2 || !block.trim() ||
          (format === "vtt" && /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block))) return block;
      const lines = block.split(/(\r?\n)/);
      const pos = lines[0].includes("-->") ? 0 : 2;
      const match = lines[pos]?.match(range);
      if (!match) throw new Error("Missing timing at cue " + (cues + 1));
      const [, indent, a, arrow, b, suffix = ""] = match;
      const adjust = (value: string) => Math.round(milliseconds(value) * fit.ratio + fit.offsetSec * 1000);
      const start = adjust(a), end = adjust(b);
      if (start < 0 || end <= start || end >= 360000000000)
        throw new Error("Invalid range at cue " + (cues + 1));
      if (start < lastStart) throw new Error("Unsorted cue " + (cues + 1));
      if (start < lastEnd) overlaps++;
      lastStart = start;
      lastEnd = Math.max(lastEnd, end);
      cues++;
      if (anchors.length || shiftMs) lines[pos] = indent + timestamp(start, a) + arrow + timestamp(end, b) + suffix;
      return lines.join("");
    }).join("");
  }
  if (!cues) throw new Error("No subtitle cues found.");
  const output = rtl ? normalizeSubtitleDirection(text, format) : text;
  return { text: output, encoding: decoded.encoding, diagnostics: decoded.diagnostics,
    cues, overlaps: styled ? null : overlaps, separatorsFixed,
    marksAdded: output.length - text.length, timing: fit };
}
