# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - Unreleased

### Added

- Newspaper "one word in focus" match-cut videos in the browser, with MP4, PNG and WAV export through WebCodecs. Nothing is uploaded.
- Works from a double-clicked `index.html`, offline, with no build step or dependencies.
- Page text in 25 languages, or your own, including right-to-left and CJK layout.
- Interface in the same 25 languages, following the browser's language, with a picker and `?ui=xx`.
- 8 papers, custom paper and ink colours, folds, three highlighter styles in any colour.
- Lens blur, colour fringing, vignette, grain and camera push.
- 14 picture sizes up to 4K, 24 to 60 frames per second.
- 5 paper sounds from CC0 recordings, or your own sound file.
- Command line (`render`, `still`, `sound`, `schema`, `describe`) with validation and `--json`, for scripts and AI agents.
- Agent skill and `AGENTS.md`.
- Embeddable engine with deterministic `drawAt(seconds)`.
- Works without a graphics card (servers, containers, CI): Chrome draws in software, more slowly but with the same look.
