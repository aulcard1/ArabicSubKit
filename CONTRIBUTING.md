# Contributing

Reports in Arabic and English are welcome. Include the file format, encoding if known, tool version, expected output and observed result. Use a short invented example. Keep private videos, personal paths, dialogue you cannot share and credentials out of issues and test fixtures.

To propose a change, create a branch, add a small failing example under `test/`, and run `npm ci` followed by `npm test` on Node.js 22 or newer. Include the reason for the behavior change and a before/after example. Keep runtime processing local and preserve source credits.

## Release checks for maintainers

1. Review the diff, attribution and tests. Check the sample in the offline HTML file.
2. Run `npm ci`, `npm test` and `npm pack`. Inspect package contents and test an installation in a clean directory.
3. Match the tag to the package version and attach the offline HTML, package archive and SHA-256 checksums to the GitHub release.
