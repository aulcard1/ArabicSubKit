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

The first command after the tests prints JSON without writing a file. The sample contains three captions and one intentional overlap. Output paths must be new and keep the original extension. Use `--shift=-250` for an earlier start or `--no-rtl` to skip direction marks.

For gradual drift, specify at least two matching times in seconds. The first value in each pair is the subtitle clock, the second is the target video clock.

```sh
node bin/cli.mjs examples/demo.srt --anchor 0:0.5 --anchor 120:121 -o synced.srt
```

A single point applies a constant offset. Multiple points must span at least 60 seconds. The tool refuses fits beyond 5% speed change or 750 ms residual error and rejects negative output times.

## Use the library

Install the release archive directly, or run `npm pack` from a checkout and install the resulting tarball in your application.

```sh
npm install https://github.com/aulcard1/ArabicSubKit/releases/download/v0.1.0/arabicsubkit-0.1.0.tgz
```

```js
import { readFile, writeFile } from "node:fs/promises";
import { repairSubtitle } from "arabicsubkit";

const input = await readFile("captions.srt");
const result = repairSubtitle(input, { format: "srt", shiftMs: 250 });
console.log(result.encoding, result.cues, result.overlaps);
await writeFile("captions.ar.srt", result.text, { flag: "wx" });
```

- `repairSubtitle(bytes, options)` accepts a Uint8Array and a required lowercase format. Optional fields include `rtl`, `shiftMs`, `encoding` and `anchors: [{ t, at }]`. It throws on uncertain decoding or unsupported timing changes.
- `decodeSubtitle(bytes, { lang, encoding })` returns candidate scores, diagnostics and a health flag for custom workflows. Arabic is the default. Byte order marks and valid UTF-8 take precedence over legacy hints.
- `subtitleDirection`, `directionalSubtitleLine`, `normalizeSubtitleDirection`, `normalizeSrtCueSeparators` and `fitManualTiming` are also exported.

## Limits and review

The repair workflow accepts files up to 2 MiB. It recognizes UTF-8, BOM-marked UTF-16, Windows-1256 and ISO-8859-6. Legacy detection is heuristic. If a short sample is ambiguous, inspect the original and try a known hint such as `--encoding windows-1256`. Review the preview before using the result. This tool does not translate speech, reconstruct missing characters, or synchronize against audio. Overlaps are reported for SRT and WebVTT and preserved. Keep your source file.

## Development and license

`npm run build` produces ESM, type declarations and a single offline HTML page. `npm test` builds and checks the library, CLI and demo. See [contributing](CONTRIBUTING.md) and [release history](CHANGELOG.md).

MIT. Adapted in part from Harbor subtitle utilities. See [source credits and notices](NOTICE.md) for the exact scope.
