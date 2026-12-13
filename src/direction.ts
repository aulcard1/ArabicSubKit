/** Content direction belongs to each subtitle line, not the interface language. */
export function subtitleDirection(line: string): 'rtl' | 'ltr' | 'auto' {
  const visible = line.replace(/\{[^}]*\}|<[^>]*>/g, '');
  const arabic = visible.match(/(?=\p{L})\p{Script=Arabic}/gu)?.length ?? 0;
  const latin = visible.match(/\p{Script=Latin}/gu)?.length ?? 0;
  // A Latin speaker name or a product title can outweigh a short reply.
  if (arabic && (arabic >= latin || /[،؛؟]/u.test(visible))) return 'rtl';
  return latin > 0 && !arabic ? 'ltr' : 'auto';
}

export function directionalSubtitleLine(line: string): string {
  // Preserve authored bidi controls. Never reverse letters, punctuation or digits.
  if (/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/i.test(line)) return line;
  const visible = line.replace(/\{[^}]*\}|<[^>]*>/g, '');
  const needsBase = /[\p{Script=Latin}\p{P}]/u.test(visible);
  return needsBase && subtitleDirection(line) === 'rtl' ? '\u200f' + line : line;
}

/** Add a paragraph base for plain Arabic dialogue; leave ASS layout/drawings intact. */
export function normalizeSubtitleDirection(text: string, format: string): string {
  if (format === 'ass' || format === 'ssa') {
    let fields: string[] = [];
    let inEvents = false;
    return text.split(/(\r?\n)/).map(line => {
      if (/^\[/.test(line)) inEvents = /^\[Events\]/i.test(line);
      if (!inEvents) return line;
      if (/^Format:/i.test(line)) fields = line.slice(7).split(',').map(s => s.trim().toLowerCase());
      if (!/^Dialogue:/i.test(line) || fields.at(-1) !== 'text' ||
          /\\(?:p\s*[1-9]|k[fo]?\s*\d)/i.test(line)) return line;
      let index = line.indexOf(':') + 1;
      for (let count = 0; count < fields.length - 1; count++) {
        const comma = line.indexOf(',', index);
        if (comma < 0) return line;
        index = comma + 1;
      }
      return line.slice(0, index) + line.slice(index).split(/(\\[Nn])/).map(part =>
        /^\\[Nn]$/.test(part) ? part : directionalSubtitleLine(part)).join('');
    }).join('');
  }
  // Only touch cue payloads: identifiers, timestamps and WebVTT metadata stay exact.
  return text.split(/(\r?\n\s*\r?\n)/).map(block => {
    if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/i.test(block)) return block;
    const lines = block.split(/(\r?\n)/);
    const timing = lines.findIndex(line =>
      /^\s*(?:\d+:)?\d{2}:\d{2}[,.]\d+\s*-->\s*(?:\d+:)?\d{2}:\d{2}[,.]\d+/.test(line));
    if (timing < 0) return block;
    return lines.map((line, i) => i > timing && i % 2 === 0 ? directionalSubtitleLine(line) : line).join('');
  }).join('');
}
