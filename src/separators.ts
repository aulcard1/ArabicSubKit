const SRT_RECOVERABLE_TIMING =
  /^\s*(\d{1,2}):([0-5]\d):([0-5]\d)[,.](\d{1,3})\s*-->\s*(\d{1,2}):([0-5]\d):([0-5]\d)[,.](\d{1,3})(?:\s+[XY][12]:\d+)*\s*$/;

// Some SRT files omit the blank line between numbered cues. Keep numbered
// dialogue unless a consecutive cue number is followed by a valid time range.
export function normalizeSrtCueSeparators(text: string): string {
  const lines = text.split(/\r\n|\r|\n/);
  const normalized: string[] = [];
  let previousIndex: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === "") previousIndex = null;
    const indexText = line.trim();
    if (/^\d+$/.test(indexText)) {
      const index = Number(indexText);
      const timing = lines[i + 1]?.match(SRT_RECOVERABLE_TIMING);
      if (timing && Number.isSafeInteger(index) &&
          toSec(timing[1], timing[2], timing[3], timing[4]) < toSec(timing[5], timing[6], timing[7], timing[8])) {
        if (previousIndex !== null && index === previousIndex + 1) {
          normalized.push("");
          previousIndex = index;
        } else if (i === 0 || lines[i - 1] === "") {
          previousIndex = index;
        }
      }
    }
    normalized.push(line);
  }
  return normalized.length === lines.length ? text : normalized.join(text.match(/\r\n|\r|\n/)?.[0] ?? "\n");
}
function toSec(h: string, m: string, s: string, ms: string): number {
  const padded = (ms + "000").slice(0, 3);
  return parseInt(h, 10) * 3600 + parseInt(m, 10) * 60 + parseInt(s, 10) + parseInt(padded, 10) / 1000;
}