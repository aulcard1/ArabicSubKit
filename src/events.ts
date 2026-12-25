import { parseTimestamp } from "./separators.js";

// ASS and legacy SSA differ in their first field (Layer vs Marked). The
// default time columns and final free-form text field have the same indices.
const defaults = ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];

export function mapEvents(
  text: string,
  visit: (payload: string, start: number | null, end: number | null) => string,
  strict = false,
): string {
  let inEvents = false, foundSection = false;
  let fields = defaults;
  const lines = text.split(/(\r?\n)/);
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    if (/^[ \t]*\[/.test(line)) {
      inEvents = /^[ \t]*\[Events\][ \t]*$/i.test(line);
      if (inEvents) foundSection = true;
      fields = defaults;
      continue;
    }
    if (!inEvents) continue;
    if (/^[ \t]*Format:/i.test(line)) {
      fields = line.slice(line.indexOf(":") + 1).split(",").map(s => s.trim().toLowerCase());
      continue;
    }
    if (!/^[ \t]*Dialogue:/i.test(line)) continue;
    const number = i / 2 + 1;
    let pos = line.indexOf(":") + 1;
    let start = null, end = null;
    // Split only up to Text. Dialogue, drawing and override tags may contain commas.
    for (let j = 0; j < fields.length - 1; j++) {
      const comma = line.indexOf(",", pos);
      if (comma < 0) { pos = -1; break; }
      if (fields[j] === "start") start = parseTimestamp(line.slice(pos, comma).trim());
      if (fields[j] === "end") end = parseTimestamp(line.slice(pos, comma).trim());
      pos = comma + 1;
    }
    if (fields.at(-1) !== "text" || pos < 0) {
      if (strict) throw new Error("Invalid ASS/SSA columns at line " + number);
      continue;
    }
    if (strict && (start === null || end === null || end <= start))
      throw new Error("Invalid ASS/SSA range at line " + number);
    lines[i] = line.slice(0, pos) + visit(line.slice(pos), start, end);
  }
  if (strict && !foundSection) throw new Error("Missing ASS/SSA events.");
  return lines.join("");
}
