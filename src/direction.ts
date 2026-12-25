import { splitBlocks } from './separators.js';
import { mapEvents } from './events.js';

const controls = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/u;
const tokens = /\{[^{}]*\}|<[^<>]*>/gu;

/** Content direction belongs to each subtitle line, not the interface language. */
export function subtitleDirection(line: string): 'rtl' | 'ltr' | 'auto' {
  const visible = line.replace(tokens, '');
  const arabic = visible.match(/(?=\p{L})\p{Script=Arabic}/gu)?.length ?? 0;
  const latin = visible.match(/\p{Script=Latin}/gu)?.length ?? 0;
  // A product title can easily outweigh a short Arabic introduction.
  if (arabic && (arabic >= latin || /[،؛؟]/u.test(visible) ||
      /^[^\p{L}]*(?=\p{L})\p{Script=Arabic}/u.test(visible))) return 'rtl';
  return latin > 0 && !arabic ? 'ltr' : 'auto';
}

function anchor(line: string): string {
  if (controls.test(line)) return line;
  const needsBase = /[\p{Script=Latin}\p{P}]/u.test(line.replace(tokens, ''));
  return needsBase && subtitleDirection(line) === 'rtl' ? '\u200f' + line : line;
}

// Track positions so an already balanced name at the edge is never dismantled.
function unmatched(text: string) {
  const opens: number[] = [], closes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '(') opens.push(i);
    else if (text[i] === ')' && opens.pop() === undefined) closes.push(i);
  }
  return { opens, closes };
}

type Row = { prefix: string; body: string; stop: string; suffix: string };

// Restrict visual-order repairs to unambiguous Arabic dialogue. Keep styling
// around the text, and do not move punctuation through inner tags or isolates.
function splitRow(line: string, previous: string): Row | null {
  if (controls.test(line.replace(/^\u200f|\u200f$/gu, '')) || subtitleDirection(line) !== 'rtl') return null;
  const prefix = line.match(/^\u200f?(?:[ \t]|\{\\[^{}]*\}|<(?:i|b|u|s|font)(?: [^<>]*)?>)*/iu)![0];
  let body = line.slice(prefix.length);
  // A parenthesis can be buried in an invalid closing tag, e.g. <)/i></i>.
  const broken = body.match(/<\)\/(i|b|u|s|font)>(?:<\/\1>)?(\u200f?)$/iu);
  if (broken) {
    const tag = broken[1];
    const opener = new RegExp('<' + tag + '(?: [^<>]*)?>', 'iu');
    const continued = new RegExp('^\\u200f?[ \\t]*<' + tag + '(?: [^<>]*)?>[^<>]*$', 'iu');
    const before = body.slice(0, -broken[0].length);
    const { opens, closes } = unmatched(before);
    if (opens.length === 1 && !closes.length && (opener.test(prefix) || continued.test(previous)))
      body = before + ')</' + tag + '>' + broken[2];
  }
  const suffix = body.match(/(?:<\/(?:i|b|u|s|font)>|\{\\[^{}]*\}|[ \t])*\u200f?$/iu)![0];
  body = body.slice(0, body.length - suffix.length);
  if (/[<>{}]/u.test(body)) return null;
  const stop = body.match(/[.!?؟…،,؛;:]+$/u)?.[0] ?? '';
  return { prefix, body: body.slice(0, body.length - stop.length), stop, suffix };
}

// Older visual-order captions sometimes put both parentheses on one side
// of a name. Restore exactly two unmatched delimiters, keeping all letters.
function repairPair(text: string): string {
  const { opens, closes } = unmatched(text);
  if (opens.length + closes.length !== 2) return text;
  const lead = text.match(/^(?:[-ـ–—][ \t]+|[«"“][ \t]*|(?:\.{3}|…)[ \t]*)?/u)![0];
  const quote = text.match(/["»”]$/u)?.[0] ?? '';
  const start = lead.length, end = text.length - quote.length - 1;
  const middle = text.slice(start + 1, end);
  if (closes[0] === start && opens[0] === end && /\p{L}/u.test(middle))
    return lead + '(' + middle + ')' + quote;
  const opening = opens.at(-1);
  if (opening !== undefined && opening > start && (opens[0] === start || closes[0] === start) &&
      !displaced.test(text.slice(start + 1).trimStart()) &&
      /\p{L}/u.test(text.slice(start + 1, opening)) && /^[^()\n]*\p{L}[^()\n]*$/u.test(text.slice(opening + 1, end + 1)))
    return lead + text.slice(start + 1, end + 1).replace(/^[ \t]+/u, '') + ')' + quote;
  // A single Arabic name can end in two closing brackets around a final stop.
  if (closes.length === 2 && closes[1] === end &&
      /^[\p{L}\p{M}]+$/u.test(text.slice(start, closes[0])) &&
      /^[؟!?]$/u.test(text.slice(closes[0] + 1, end)))
    return lead + '(' + text.slice(start, end) + quote;
  const closing = closes[0];
  if (closing > start && closing < end && (closes.at(-1) === end || opens[0] === end) &&
      /^[^()\n]*\p{L}[^()\n]*$/u.test(text.slice(start, closing)) && /\p{L}/u.test(text.slice(closing + 1, end)))
    return lead + '(' + text.slice(start, end).replace(/[ \t]+$/u, '') + quote;
  return text;
}

const displaced = /^(?:\.{1,2}(?!\.)|[!?؟]{1,3}|[،,؛;:])(?=[ \t]*(?:[()«"“]|(?=\p{L})\p{Script=Arabic}))/u;

function repairRows(lines: string[]): string[] {
  if (lines.length > 64 || lines.some(line => line.length > 2048)) return lines;
  const rows = lines.map((line, i) => splitRow(line, lines[i - 1] ?? ''));
  for (const [i, row] of rows.entries()) {
    if (!row || /^[:;][()](?:[ \t]|$)/u.test(row.body)) continue;
    const head = row.body.match(displaced)?.[0];
    if (!head) continue;
    if (!row.stop) row.stop = head;
    else {
      // A wrapped comma before a complete question belongs to the previous row.
      const prev = rows[i - 1];
      if (!prev || prev.stop || !/[\p{L}\p{M}\p{N})]$/u.test(prev.body) ||
          !/^[،,][ \t]+\p{Script=Arabic}/u.test(row.body) || !/[.؟!]$/u.test(row.stop)) continue;
      prev.stop = head;
    }
    row.body = row.body.slice(head.length).trimStart();
  }
  const bodies = rows.map((row, i) => row?.body ?? lines[i].replace(tokens, ''));
  const { opens, closes } = unmatched(bodies.join('\n'));
  if (opens.length || closes.length) {
    // Avoid touching brackets paired across lines. The count drops exactly
    // when a closing bracket on a later row matched an earlier opening one.
    const local = bodies.map(unmatched);
    const onlyLocal = local.reduce((count, row) => count + row.opens.length, 0) === opens.length;
    if (onlyLocal) {
      for (const row of rows) if (row) row.body = repairPair(row.body);
      const [a, b] = rows;
      if (a && b && !a.stop && lines.slice(2).every(line => !line.trim()) &&
          ((opens.length === 2 && !closes.length && local[0].opens.length === 1) ||
           (closes.length === 2 && !opens.length && local[0].closes.length === 1))) {
        [a.body, b.body] = repairPair(a.body + '\n' + b.body).split('\n');
      }
    }
  }
  return rows.map((row, i) => row ? row.prefix + row.body + row.stop + row.suffix : lines[i]);
}

export function directionalSubtitleLine(line: string): string {
  return anchor(repairRows([line])[0]);
}

// Keep original CRLF, LF and ASS hard/soft breaks byte for byte.
function formatRows(parts: string[]): string {
  const lines = repairRows(parts.filter((_, i) => i % 2 === 0));
  return parts.map((part, i) => i % 2 ? part : anchor(lines[i / 2])).join('');
}

// Shared with the repair pipeline so diagnostics see the final, displayed payload.
export function normalizeDialogue(payload: string, ass: boolean): string {
  if (!ass) return formatRows(payload.split(/(\r?\n)/));
  const parts: string[] = [];
  let start = 0;
  // Only override blocks can enable drawings or karaoke. A literal \N
  // inside one of these blocks is not a dialogue break.
  for (const match of payload.matchAll(/\{[^{}]*\}|\\[Nn]/gu)) {
    if (match[0].startsWith('{')) {
      if (/\\(?:p[ \t]*0*[1-9]|k[fot]?[ \t]*\d)/iu.test(match[0])) return payload;
    } else {
      parts.push(payload.slice(start, match.index), match[0]);
      start = match.index + 2;
    }
  }
  parts.push(payload.slice(start));
  return formatRows(parts);
}

/** Add a paragraph base for plain Arabic dialogue; leave ASS layout/drawings intact. */
export function normalizeSubtitleDirection(text: string, format: string): string {
  if (format === 'ass' || format === 'ssa') {
    return mapEvents(text, payload => normalizeDialogue(payload, true));
  }
  // Only touch cue payloads: identifiers, timestamps and WebVTT metadata stay exact.
  return splitBlocks(text).map((block, i) => {
    if (i % 2) return block;
    const lines = block.split(/(\r?\n)/);
    // STYLE and REGION may also be identifiers when followed by timing.
    if (format === 'vtt' && ((!i && /^WEBVTT(?:[ \t]|$)/.test(lines[0])) ||
        /^NOTE(?:[ \t]|$)/.test(lines[0]))) return block;
    const timing = lines[0].includes('-->') ? 0 : 2;
    if (!/^\s*(?:\d+:)?\d{2}:\d{2}[,.]\d+\s*-->\s*(?:\d+:)?\d{2}:\d{2}[,.]\d+/.test(lines[timing] ?? ''))
      return block;
    return lines.slice(0, timing + 2).join('') + formatRows(lines.slice(timing + 2));
  }).join('');
}
