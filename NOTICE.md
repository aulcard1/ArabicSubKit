# Source credits

ArabicSubKit is an independent extraction of subtitle utilities from a locally modified [Harbor](https://github.com/Loukass23/harbor) checkout based on commit `c6c583ea339e83bac42caa23e4ecba08e68f8fd6`.

| Module | Source under Harbor's src/lib/subtitles | Changes |
| --- | --- | --- |
| encoding.ts | encoding.ts | Standalone candidate scoring, Arabic default, independent of player settings |
| direction.ts | text-direction.ts | Per-line bidi handling and preservation of ASS tags |
| separators.ts | parser.ts | Only the numbered SRT separator repair and time helper |
| timing.ts | manual-timing.js and declarations | Typed timing fit for manual anchors |

Retain both [Harbor](licenses/Harbor.txt) and [subtitle repair](licenses/Harbor-repair.txt) notices when redistributing these portions. The standalone pipeline, CLI, offline demo and test cases are part of ArabicSubKit. No player assets, remote subtitle providers, media, models or native application components are included.
