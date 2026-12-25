# ArabicSubKit

[![Tests](https://github.com/aulcard1/ArabicSubKit/actions/workflows/test.yml/badge.svg)](https://github.com/aulcard1/ArabicSubKit/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-106b5d)](LICENSE)
[العربية](README.ar.md) · [Download the offline tool](https://github.com/aulcard1/ArabicSubKit/releases/latest/download/ArabicSubKit.html) · [Releases](https://github.com/aulcard1/ArabicSubKit/releases)

Read legacy Arabic subtitles, keep mixed Arabic and Latin dialogue in logical order, and correct subtitle timing locally. Use the standalone Arabic interface, the command line, or the typed JavaScript library. No runtime dependencies.

## Try it in a browser

Download **ArabicSubKit.html** from the [latest release](https://github.com/aulcard1/ArabicSubKit/releases/latest). Save it as an HTML file, open it in a modern browser, and select **جرّب مثالًا**. You can also drop a file, compare the preview and save a new UTF-8 copy. Processing happens in the current tab, including when offline.

| Input | What changes | What stays intact |
| --- | --- | --- |
| SRT | Encoding, direction, missing separators between consecutive numbered cues, optional timing | Dialogue order, styling and intentional overlaps |
| WebVTT | Encoding, direction and optional timing | Cue identifiers, notes and positioning settings |
| ASS / SSA | Encoding and plain dialogue direction | Timing, drawing commands and karaoke lines |

For example, an SRT caption starting at `00:00:01,250` shifts to `00:00:01,500` with `--shift 250`. In `الموعد 12:30، على الرصيف B.`, a leading right-to-left mark (U+200F) anchors punctuation. The digits remain in their original order. Existing direction marks are respected.

## Check timing and reading speed

For a delay that grows from 5 seconds at the start to 17 seconds at minute 20, enter the pairs (0, 5) and (1200, 1217) in the browser. The corrected time for a cue at 600 seconds is 611 seconds. The optional middle checkpoint tests this prediction independently. If the error exceeds 750 ms, check the edit and your reference points. A separate manual shift applies after the fit.

The reading report flags fast dialogue, long lines and crowded cues. Defaults are 20 visible characters per second, 42 per line and two explicit lines, informed by the [Arabic timed text guide](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215517947-Arabic-Timed-Text-Style-Guide). Counts approximate graphemes including spaces and exclude formatting, direction marks and ASS drawings. They do not measure rendered width, comprehension or translation quality. The report never rewrites a cue. The offline interface lets you switch between 17, 20 and 23 characters per second.

## Run from source

Use Node.js 22 or newer with full ICU and npm.

```sh
git clone https://github.com/aulcard1/ArabicSubKit.git
cd ArabicSubKit
npm ci
npm test
node bin/cli.mjs examples/demo.srt
node bin/cli.mjs examples/demo.srt --shift 250 -o adjusted.srt
```

The first command after the tests prints JSON without writing a file. The sample contains three captions and one intentional overlap. Output paths must be new and keep the original extension. Use `--shift -250` or `--shift=-250` for an earlier start. `--no-rtl` skips direction marks and punctuation repairs. Only `--anchor` can be repeated.

For gradual drift, specify at least two matching times in seconds. The first value in each pair is the subtitle clock, the second is the target video clock.

```sh
node bin/cli.mjs examples/demo.srt --anchor 0:0.5 --anchor 120:121 -o synced.srt
```

A single point applies a constant offset. Multiple points must span at least 60 seconds. The tool refuses fits beyond 5% speed change or 750 ms residual error and rejects negative output times.

## Use the library

Install the release archive directly, or run `npm pack` from a checkout and install the resulting tarball in your application.

```sh
npm install https://github.com/aulcard1/ArabicSubKit/releases/download/v0.2.0/arabicsubkit-0.2.0.tgz
```

```js
import { readFile, writeFile } from "node:fs/promises";
import { repairSubtitle } from "arabicsubkit";

const input = await readFile("captions.srt");
const result = repairSubtitle(input, { format: "srt", shiftMs: 250 });
console.log(result.encoding, result.cues, result.overlaps, result.readability);
await writeFile("captions.ar.srt", result.text, { flag: "wx" });
```

- `repairSubtitle(bytes, options)` accepts a Uint8Array and a required lowercase format. Optional fields include `rtl`, `shiftMs`, `encoding` and `anchors: [{ t, at }]`. It throws on uncertain decoding or unsupported timing changes.
- `decodeSubtitle(bytes, { lang, encoding })` returns candidate scores, diagnostics and a health flag for custom workflows. Arabic is the default. Byte order marks and valid UTF-8 take precedence over legacy hints.
- `subtitleDirection`, `directionalSubtitleLine`, `normalizeSubtitleDirection`, `normalizeSrtCueSeparators` and `fitManualTiming` are also exported.

### Player integration

Pass the original bytes once. Use the same returned text for playback and sync analysis. Keep the original bytes for corrections and apply timing edits only once. Set `rtl: false` to keep original punctuation. On failure, ask for a known encoding or a corrected file.

- `result.repairedLines` counts physical lines changed beyond direction marks. `marksAdded` counts only added RLM characters.
- `result.dialogue.likelyArabic` is true, false or null (insufficient evidence). It measures Arabic script in dialogue. It cannot distinguish all languages using that script.
- `result.readability` includes counts and up to ten examples with 1-based cue numbers, start times in milliseconds and measured values. Use `readability: { maxCps: 17, maxLineLength: 42, maxLines: 2 }` to customize. `createReadabilityInspector()` is also exported for already-parsed cues.
- `result.inlineTimestamps` counts WebVTT word timestamps checked. They move with their cues. Invalid order, timing ranges or ambiguous glued cue boundaries stop the repair. ASS/SSA timing remains read-only and Dialogue events require valid start and end columns.

## Limits and review

The repair workflow accepts files up to 2 MiB. It recognizes UTF-8, UTF-16 (with a BOM or strong byte alignment and timing evidence), Windows-1256 and ISO-8859-6. Legacy detection is heuristic. If a short sample is ambiguous, inspect the original and try a known hint such as `--encoding windows-1256`. Review the preview before using the result. This tool does not translate speech, reconstruct missing characters, or synchronize against audio. Overlaps are reported for SRT and WebVTT and preserved. Keep your source file.

## Development and license

`npm run build` produces ESM, type declarations and a single offline HTML page. `npm test` builds and checks the library, CLI and demo. See [contributing](CONTRIBUTING.md) and [release history](CHANGELOG.md).

MIT. Adapted in part from Harbor subtitle utilities. See [source credits and notices](NOTICE.md) for the exact scope.
