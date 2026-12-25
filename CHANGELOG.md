# Changelog

## 0.2.0

- Add an advisory reading report with measured cue examples, a dialogue script hint, and separate counts for marks and visible line repairs.
- Repair displaced Arabic punctuation and paired brackets conservatively, including selected broken closing tags. Keep authored controls, multi-line pairs, ASS drawings and karaoke.
- Detect structured BOM-less UTF-16, block suspect mixed encodings and request a hint for more ambiguous short legacy words.
- Preserve local SRT line endings and Arabic-Indic identifiers. Refuse partial timing edits and validate ASS/SSA events within their section.
- Shift WebVTT inline timestamps with their cues while retaining identifiers and metadata. Fix inclusive drift boundaries and decimal rounding.
- Add optional two-point drift correction with an independent midpoint check to the offline page. Accept both spellings of a negative CLI shift and reject duplicated scalar options.
- Compatibility note: ambiguous files and malformed events that used to pass may now require a known encoding or corrected timing. Direction repair can move punctuation. Disable RTL repair for encoding-only and timing-only use.

## 0.1.0

First public release.

- Score Arabic Windows-1256 and ISO-8859-6 text and flag ambiguous decodes.
- Preserve punctuation, mixed scripts and authored directional controls.
- Repair numbered SRT separators and report SRT and WebVTT overlaps.
- Apply constant offsets or reference-based drift correction.
- Provide a typed ESM package, CLI and single-file Arabic browser interface.
