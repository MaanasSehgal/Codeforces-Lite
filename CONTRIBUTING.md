# Contributing

## Start with an issue

Open or pick an [issue](https://github.com/MaanasSehgal/Codeforces-Lite/issues) before coding. Comment on it to claim it. A PR without a linked issue is closed, except a typo or docs fix.

Keep each PR to one cohesive feature or fix. Put unrelated changes in separate PRs.

For a large feature, post a short plan in the issue. Describe what changes, which files it touches, and any UI change with a sketch. Wait for a maintainer to reply before building. Do not make visible UI changes beyond what the issue agreed on.

## Set up locally

Fork the repository and clone your fork. Install Node.js and npm. The repository does not specify a Node.js version in `package.json`.

Run these commands from the repository root:

```sh
npm install
npm run build:chrome
```

Open `chrome://extensions`, enable Developer mode, and choose Load unpacked. Select `dist/chrome`. After each build, reload the extension and refresh the Codeforces problem page.

For a development build, run `npm run build:dev:chrome`. The `npm run start` script runs the webpack development server. Use `npm run build:chrome` for the unpacked build you submit for review.

## Name your branch

Use one of these forms:

- `feature/<kebab-topic>`
- `fix/<kebab-topic>`
- `docs/<kebab-topic>`
- `chore/<kebab-topic>`

Example: `fix/run-result-tab-switch`.

## Write focused commits

Make each commit one idea that builds alone. Write an imperative sentence of about 12 words or fewer. Name what it touches and omit the final period.

Example: `Show late samples only on the problem they came from`.

Do not use `feat:` or `fix:` prefixes in commits or PR titles. PRs are squash merged, so the PR title becomes the commit on `main`.

## Keep changes cohesive

Split by cohesion, never by line count. Each PR must build, run, and make sense alone.

Split a refactor from a behavior change. Split two features that share no code. Put a dependency bump or config change in a separate PR unless the feature needs it.

Keep code with its tests or proof scripts. Keep a helper with its first caller.

For stacked PRs, put `Depends on #<n>` at the top of the description and base the PR on the parent branch.

## Write readable code

- Use clear names and small functions. Remove dead code and stray `console.log` calls.
- Match nearby code: React function components, hooks, the zustand store in `src/zustand`, and shared constants in `src/data/constants.ts`.
- Import paths from `src/...`. Do not use `../..` imports.
- Add a JSDoc block to every exported function or component explaining what it is for. Comments explain why, never what the next line does.
- Use braces on every `if` and loop. Follow `.prettierrc.json`: two spaces, semicolons, double quotes, and a 100-character print width. Follow the hook rules in `eslint.config.js`.
- Handle no network, rate limits, a logged-out user, and tab switches during async work.
- Explain every new dependency in the PR.

## Title your PR

Use `[<Area>] <Change, imperative, sentence case>`. Describe one change. For two closely tied changes, use `[<Area>] <Change> + <Change>`.

Pick one area: `Editor`, `Code Runner`, `Submit`, `Test Cases`, `Dark Mode`, `Settings`, `Feedback`, `Usage`, `Storage`, `Build`, `Docs`, or `Release`. Propose a new area in the PR only when none fits.

Good titles:

- `[Code Runner] Keep a run and its result with the problem it started on`
- `[Dark Mode] Show the Codeforces logo in its true colors`

Bad titles:

- `feat: added stuff`
- `Fixes`
- `Update TestCases.tsx`
- `Feat : Allow users to ...`

## Describe and prove the change

Use the PR template. Keep its section order and drop sections with nothing real in them, except the required Proof section and checklist.

- Overview: write two or three sentences about what the change adds or fixes and its scope. Link the issue with `Closes #<issue>`. For a typo or docs fix without an issue, state the exception.
- How it works: for new behavior, give a short flow and bullets covering failure paths. A Mermaid diagram is welcome.
- Fixes: use only for bugs on `main`. Give each bug a heading, then Before, Impact, and Now.
- Other changes: use one bullet per change.
- Files changed: list files and what changed in a table.
- Manual testing: give real steps on a real Codeforces problem page and expected results. Cover relevant failure and edge paths, including tab switches, logged-out use, an empty editor, and slow network.
- Proof: include screenshots or a short recording of every UI state touched, in light and dark themes. A UI change without screenshots or a recording is not reviewed. Include every command run and its result, including any added script or test.

Run `npm run build:chrome` and confirm it exits 0. Test the unpacked build from `dist/chrome` in Chrome. Run `npx tsc --noEmit -p tsconfig.app.json` and confirm it adds no new error. Report existing errors separately. Self-review the diff line by line before requesting review.

## Review process

A maintainer reviews within about a week. Address each comment with a new commit. Do not force-push after review starts, so comments stay attached. Reply only where a comment needs an answer.

A maintainer merges with squash. PRs with no reply for 30 days may be closed.
