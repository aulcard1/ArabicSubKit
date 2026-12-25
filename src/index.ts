import { decodeSubtitle } from "./encoding.js";
import { normalizeDialogue } from "./direction.js";
import { normalizeSrtCueSeparators, parseTimestamp, splitBlocks } from "./separators.js";
import { fitManualTiming, type ManualTimingPoint } from "./timing.js";
import { mapEvents } from "./events.js";
import { createReadabilityInspector, type ReadabilityOptions } from "./readability.js";
import { dialogueInspector } from "./dialogue.js";

export * from "./encoding.js";
export { directionalSubtitleLine, normalizeSubtitleDirection, subtitleDirection } from "./direction.js";
export { createReadabilityInspector, type ReadabilityOptions };
export * from "./timing.js";
export { normalizeSrtCueSeparators };

export type Format = "srt" | "vtt" | "ass" | "ssa";
export interface RepairOptions {
  format: Format;
  encoding?: "windows-1256" | "iso-8859-6";
  rtl?: boolean;
  shiftMs?: number;
  /** Advisory thresholds only. The inspector never clips, retimes or reflows a cue. */
  readability?: ReadabilityOptions;
  /** Reference points in seconds, from subtitle time t to video time at. */
  anchors?: ManualTimingPoint[];
}

export const MAX_BYTES = 2 * 1024 * 1024;
const range = /^([ \t]*)([\d:.,]+)([ \t]*-->[ \t]*)([\d:.,]+)([ \t].*)?$/;

function timestamp(ms: number, original: string) {
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(ms / 3600000);
  const prefix = hours || original.split(":").length === 3 ? two(hours) + ":" : "";
  return prefix + two(Math.floor(ms / 60000) % 60) + ":" + two(Math.floor(ms / 1000) % 60)
    + (original.includes(",") ? "," : ".") + String(ms % 1000).padStart(3, "0");
}

function measureRepairs(before: string, after: string) {
  let marksAdded = 0, repairedLines = 0;
  if (before !== after) {
    const original = before.split("\n"), result = after.split("\n");
    for (let i = 0; i < original.length; i++) {
      if (original[i] === result[i]) continue;
      const a = original[i].replaceAll("\u200f", ""), b = result[i].replaceAll("\u200f", "");
      marksAdded += (result[i].length - b.length) - (original[i].length - a.length);
      if (a !== b) repairedLines++;
    }
  }
  return { marksAdded, repairedLines };
}

/** Reject uncertain decodes and invalid time ranges before emitting a file. */
export function repairSubtitle(bytes: Uint8Array, options: RepairOptions) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_BYTES)
    throw new Error("Expected a nonempty subtitle file up to 2 MiB.");
  const { format, encoding, rtl = true, shiftMs = 0, anchors = [] } = options;
  if (!["srt", "vtt", "ass", "ssa"].includes(format)) throw new Error("Unsupported format.");
  if (encoding !== undefined && !["windows-1256", "iso-8859-6"].includes(encoding))
    throw new Error("Unsupported encoding hint.");
  if (typeof rtl !== "boolean") throw new Error("Expected a boolean rtl option.");
  if (!Number.isSafeInteger(shiftMs) || Math.abs(shiftMs) > 86400000)
    throw new Error("Use an integer shift within one day.");
  if (!Array.isArray(anchors) || anchors.length > 100) throw new Error("Use at most 100 reference points.");
  const styled = format === "ass" || format === "ssa";
  const edit = shiftMs !== 0 || anchors.length !== 0;
  if (styled && edit) throw new Error("Timing edits require SRT or WebVTT.");
  const fit = fitManualTiming(anchors, shiftMs / 1000);
  if (fit.issue) throw new Error("Check timing references: " + fit.issue);
  const decoded = decodeSubtitle(bytes, { lang: "ar", encoding });
  if (!decoded.healthy) throw new Error("Unsafe decode: " +
    decoded.diagnostics.map(item => item.code).join(", "));
  const source = decoded.text.replace(/\r(?!\n)/g, "\n");
  let text = format === "srt" ? normalizeSrtCueSeparators(source) : source;
  const separatorsFixed = text !== source;
  const dialogue = dialogueInspector();
  const reading = createReadabilityInspector(options.readability);
  let marksAdded = 0, repairedLines = 0;
  function processDialogue(payload: string, start: number, end: number) {
    const result = rtl ? normalizeDialogue(payload, styled) : payload;
    const changes = measureRepairs(payload, result);
    marksAdded += changes.marksAdded;
    repairedLines += changes.repairedLines;
    dialogue.add(result, styled);
    reading.add(result, start, end, styled);
    return result;
  }
  let cues = 0, overlaps = 0, inlineTimestamps = 0;
  if (styled) {
    text = mapEvents(text, (payload, start, end) => {
      if (start === null || end === null) throw new Error("Missing ASS/SSA timing.");
      cues++;
      return processDialogue(payload, start, end);
    }, true);
  } else {
    const vtt = format === "vtt";
    if (vtt && !/^WEBVTT(?:[ \t]|\r?\n|$)/.test(text)) throw new Error("Missing WEBVTT header.");
    let lastEnd = -1, lastStart = -1;
    const adjust = (time: number) => {
      const ms = time * fit.ratio + fit.offsetSec * 1000;
      // Decimal anchors can put an exact half-millisecond just below the tie.
      return Math.round(ms + 1e-7);
    };
    text = splitBlocks(text).map((block, i) => {
      if (i % 2 || !block.trim()) return block;
      const lines = block.split(/(\r?\n)/);
      if (vtt && /^NOTE(?:[ \t]|$)/.test(lines[0])) return block;
      const pos = lines[0].includes("-->") ? 0 : 2;
      const match = lines[pos]?.match(range);
      // STYLE / REGION can be identifiers. Only skip actual metadata blocks.
      if (vtt && (i === 0 || (!match && /^(?:STYLE|REGION)[ \t]*$/.test(lines[0])))) {
        if (lines.some(line => range.test(line))) throw new Error("Missing separator after WebVTT metadata.");
        return block;
      }
      const cue = cues + 1;
      if (!match) throw new Error("Missing timing at cue " + cue);
      const [, indent, a, arrow, b, suffix = ""] = match;
      const from = parseTimestamp(a), to = parseTimestamp(b);
      if (from === null || to === null) throw new Error("Invalid timestamp at cue " + cue);
      const start = adjust(from), end = adjust(to);
      if (start < 0 || end <= start || end >= 360000000000)
        throw new Error("Invalid range at cue " + cue);
      if (start < lastStart) throw new Error("Unsorted cue " + cue);
      if (start < lastEnd) overlaps++;
      lastStart = start;
      lastEnd = Math.max(lastEnd, end);
      cues++;
      if (edit) lines[pos] = indent + timestamp(start, a) + arrow + timestamp(end, b) + suffix;
      let previous = start;
      for (let j = pos + 2; j < lines.length; j += 2) {
        // Don't move only half a file when a non-consecutive cue lacks a separator.
        if (range.test(lines[j])) throw new Error("Missing separator after cue " + cue);
        if (!vtt || !lines[j].includes("<")) continue;
        lines[j] = lines[j].replace(/<((?:\d+:)?\d\d:\d\d\.\d{3})>/g, (tag, mark) => {
          const raw = parseTimestamp(mark);
          if (raw === null) throw new Error("Invalid inline timestamp at cue " + cue);
          const time = adjust(raw);
          if (time <= previous || time >= end) throw new Error("Invalid inline range at cue " + cue);
          previous = time;
          inlineTimestamps++;
          return edit ? "<" + timestamp(time, mark) + ">" : tag;
        });
      }
      return lines.slice(0, pos + 2).join("") +
        processDialogue(lines.slice(pos + 2).join(""), start, end);
    }).join("");
  }
  if (!cues) throw new Error("No subtitle cues found.");
  return { text, encoding: decoded.encoding, diagnostics: decoded.diagnostics,
    cues, overlaps: styled ? null : overlaps, separatorsFixed, inlineTimestamps,
    marksAdded, repairedLines, dialogue: dialogue.summary(), readability: reading.summary(), timing: fit };
}
