# Repository instructions

## Runtime and style

- Keep the project compatible with Node.js 20 and CommonJS.
- Match existing JavaScript style: two-space indentation, single quotes, semicolons, small functions, and plain objects.
- Do not add a dependency, framework, build system, class hierarchy, Manager, Factory, or generic `utils` module unless the existing platform cannot reasonably implement the requirement.
- Preserve existing public exports when refactoring unless the task explicitly authorizes a breaking change.

## Architecture boundaries

- Keep task entry points (`src/report.js`, `src/scraper.js`, `src/summarize.js`, `src/html_generator.js`, `src/regenerate_history.js`) focused on orchestration.
- Put GitHub network access in `src/github/`; use the shared timeout and retry behavior.
- Put candidate normalization, source merging, and future discovery scoring in `src/discovery/`; keep these functions network-free and independently testable.
- Put history reading, ranking, and navigation logic in `src/history/`. Keep ranking calculations pure and independently testable.
- Render both the index and historical pages through `src/rendering/pageRenderer.js`; do not duplicate template replacement logic.
- Use `src/infrastructure/fileStore.js` for generated JSON, Markdown, HTML, cache, and run-log writes. Do not write final artifacts directly.
- Put input/output contracts and publish checks in `src/validation/`; validate generated data before writing it.
- Treat `src/dataProcessor.js` as a compatibility facade. New behavior belongs in the specific domain module unless it is summary enrichment owned by that file.
- Infrastructure modules must not depend on task entry points.

## Data invariants

- Scraped repository name, URL, stars, language, and ranking are authoritative. AI output may add editorial fields but must not replace scraped facts.
- Discovery selection must retain `section`, numeric scores, signals, sources, and human-readable selection reasons. Do not fabricate novelty or growth when history is unavailable.
- Keep the stored section keys `hot`, `new`, and `discovery` stable, but do not render section labels, counts, or project rank numbers on the homepage. The desktop homepage uses compact `3 + 3 + 2` rows in one viewport with no scrolling. Random theme changes exclude the current palette and can reveal midnight from a regular theme. Keep random history available offline via embedded date JSON without a date picker. Keep desktop summaries within four lines, paginate details and favorites, and load full photos and ranking data on demand. Theme changes draw three distinct previews excluding the previous group. Reserve the fireworks photo for midnight. Homepage summary lengths are part of the rendering contract and must stay synchronized between the AI prompt, validation, CSS line clamps, and tests.
- Parse `--date` through `src/infrastructure/cli.js`; use `YYYY-MM-DD` and do not duplicate date parsing in entry points.
- Generated artifacts include `data/candidates_*.json`, `data/trending_*.json`, `data/ranking_data.js`, `data/history_dates.json`, `reports/daily_*`, and `index.html`. Rebuild them with project commands instead of hand-editing repeated content.
- Never log or persist API keys, tokens, authorization headers, or `.env` contents.
- Pipeline-level failures must produce a non-zero exit. A recoverable single-repository enrichment failure may warn and retain the base scraped record.

## Verification

- Tests use the built-in `node:test` runner. Network and AI behavior must use fixtures or injected fakes; tests must not call live services.
- Add a regression test for bug fixes and focused tests for new pure logic, validation failures, CLI behavior, and pipeline state changes.
- Run `npm test` for every code change.
- For generation or rendering changes, run `npm run verify -- --date <existing-complete-date>` and confirm the intended HTML/report output.
- Run `git diff --check` and inspect `git status --short`. Do not include unintended changes under `data/`, `reports/`, or `index.html`.
- When commands, directories, data contracts, generated artifacts, or pipeline stages change, update `README.md` and this file in the same change.

## Detailed guidance

- Read the `README.md` “开发规范” section before changing architecture, generated data, tests, or the report pipeline.
