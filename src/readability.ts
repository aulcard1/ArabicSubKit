export interface ReadabilityOptions {
  /** Advisory thresholds for visible dialogue. None of these change the cue. */
  maxCps?: number;
  maxLineLength?: number;
  maxLines?: number;
}

type Example = { cue: number; startMs: number; cps: number; longestLine: number; lines: number };

const segmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("ar", { granularity: "grapheme" }) : null;

// Avoid segmenter allocation for common unvocalized Arabic and ASCII dialogue.
// Combining marks, emoji and other scripts take the grapheme-aware path.
function visibleLength(line: string) {
  if (/^[\x20-\x7e\u00a0،؛؟\u0620-\u064a\u0660-\u066d\u0671-\u06d3]*$/u.test(line))
    return line.length;
  let count = 0;
  if (segmenter) {
    for (const _ of segmenter.segment(line)) count++;
  } else {
    // Approximation for older viewers that lack Intl.Segmenter.
    for (const c of line) if (!/[\p{M}\u200c\u200d]/u.test(c)) count++;
  }
  return count;
}

const entities: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", lrm: "", rlm: "",
};

function visibleText(payload: string, ass: boolean) {
  if (ass && /\{[^{}]*\\p[ \t]*0*[1-9]/iu.test(payload)) return "";
  const plain = payload.replace(ass ? /\{[^{}]*\}/g : /\{\\[^{}]*\}/g, "")
    .replace(/\\[Nn]/g, "\n").replace(/\\h/g, " ");
  if (ass) return plain;
  return plain.replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?[a-z][^<>]*>|<(?:\d+:)?\d\d:\d\d\.\d{3}>/gi, "")
    .replace(/&(amp|lt|gt|quot|apos|nbsp|lrm|rlm|#\d{1,7}|#[xX][\da-fA-F]{1,6});/g,
      (entity, name: string) => {
        if (name[0] !== "#") return entities[name];
        const n = Number(name.slice(1).replace(/^[xX]/, "0x"));
        return n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : entity;
      });
}

/** Report potential reading pressure after timing edits. Examples contain no dialogue. */
export function createReadabilityInspector(options: ReadabilityOptions = {}) {
  const { maxCps = 20, maxLineLength = 42, maxLines = 2 } = options;
  if (!Number.isFinite(maxCps) || maxCps <= 0 ||
      !Number.isSafeInteger(maxLineLength) || maxLineLength <= 0 ||
      !Number.isSafeInteger(maxLines) || maxLines <= 0)
    throw new RangeError("Use positive reading limits and whole line lengths and counts.");

  let cue = 0, checked = 0, fast = 0, long = 0, crowded = 0, flagged = 0;
  const examples: Example[] = [];
  return {
    add(payload: string, startMs: number, endMs: number, ass = false) {
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs)
        throw new RangeError("Invalid time interval for readability.");
      cue++;
      let lines = 0, longestLine = 0, total = 0;
      const text = visibleText(payload, ass)
        .replace(/[\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu, "");
      for (const line of text.split(/[\r\n\u2028\u2029]+/u)) {
        const length = visibleLength(line.trim());
        if (!length) continue;
        lines++;
        longestLine = Math.max(longestLine, length);
        total += length;
      }
      if (!lines) return;
      checked++;
      const cps = total * 1000 / (endMs - startMs);
      const tooFast = cps > maxCps, tooLong = longestLine > maxLineLength, tooMany = lines > maxLines;
      if (tooFast) fast++;
      if (tooLong) long++;
      if (tooMany) crowded++;
      if (!tooFast && !tooLong && !tooMany) return;
      flagged++;
      if (examples.length < 10) examples.push({ cue, startMs, cps, longestLine, lines });
    },
    summary() {
      return { checked, fast, long, crowded, flagged, examples: examples.map(item => ({ ...item })) };
    },
  };
}
