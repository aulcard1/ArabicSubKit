const CLOCK = /^(?:(\d{1,5}):)?([0-5]\d):([0-5]\d)[.,](\d{1,3})$/;
const SRT_RECOVERABLE_TIMING =
  /^[ \t]*([\d:.,]+)[ \t]*-->[ \t]*([\d:.,]+)(?:[ \t]+[XY][12]:\d+)*[ \t]*$/;
// Keep separators as odd entries, including a single blank line before cue 1.
export function splitBlocks(text: string): string[] {
  return text.split(/((?:^|\r?\n)(?:[ \t]*\r?\n)+)/);
}

const BLANK = /^[ \t]*$/;

/** The timing editor and separator recovery must agree on each clock, in milliseconds. */
export function parseTimestamp(mark: string): number | null {
  const parts = mark.match(CLOCK);
  if (!parts) return null;
  return ((Number(parts[1] ?? 0) * 60 + Number(parts[2])) * 60 +
    Number(parts[3])) * 1000 + Number(parts[4].padEnd(3, "0"));
}

// Some SRT files omit the blank line between numbered cues. Keep numbered
// dialogue unless a consecutive cue number is followed by a valid time range.
export function normalizeSrtCueSeparators(text: string): string {
  const lines = text.split(/(\r\n|\r|\n)/);
  let changed = false;
  let previousIndex: number | null = null;
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    if (BLANK.test(line)) {
      previousIndex = null;
      continue;
    }
    const indexText = line.trim();
    if (!/^[0-9٠-٩۰-۹]+$/.test(indexText)) continue;
    const timing = lines[i + 2]?.match(SRT_RECOVERABLE_TIMING);
    if (!timing) continue;
    // Compare Arabic-Indic and Persian digits numerically without rewriting the ID.
    const index = Number(indexText.replace(/[٠-٩۰-۹]/g, digit =>
      String(digit.charCodeAt(0) - (digit >= "۰" ? 0x06f0 : 0x0660))));
    const start = parseTimestamp(timing[1]), end = parseTimestamp(timing[2]);
    if (!Number.isSafeInteger(index) || start === null || end === null || start >= end) continue;
    if (previousIndex !== null && index === previousIndex + 1) {
      // Duplicate the local terminator only. Some files mix LF and CRLF.
      lines[i - 1] += lines[i - 1];
      changed = true;
      previousIndex = index;
    } else if (i === 0 || BLANK.test(lines[i - 2])) {
      previousIndex = index;
    }
  }
  return changed ? lines.join("") : text;
}
