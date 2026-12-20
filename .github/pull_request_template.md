<!-- For a stack, put Depends on #<n> above Overview and base this PR on its parent branch. -->
<!-- Keep this order. Drop sections with nothing real in them, but keep Proof and the checklist. -->

## Overview

<!-- Write 2 or 3 sentences about the change and its scope. State the exception for a typo or docs fix without an issue. -->

Closes #<issue>

## How it works

<!-- For new behavior, give a short flow and bullets covering failure paths. Mermaid is welcome. -->

## Fixes

<!-- Only for bugs on main. Repeat this block for each bug. -->

### <the bug>

**Before**:

**Impact**:

**Now**:

## Other changes

<!-- One bullet per change. -->

## Files changed

| File | What changed |
| --- | --- |

## Manual testing

<!-- Use real steps on a real Codeforces problem page. Cover relevant tab switches, logged-out use, empty editor, and slow network. -->

| # | Steps | Expected |
| --- | --- | --- |

## Proof

<!-- Required. Attach screenshots or a short recording of each UI state touched, in light and dark themes. -->
<!-- List commands and results: npm run build:chrome, npx tsc --noEmit -p tsconfig.app.json, and any added script or test. -->

- [ ] The title follows `[Area] Change`.
- [ ] Linked issue.
- [ ] `npm run build:chrome` exits 0 and the unpacked build from `dist/chrome` was tested in Chrome.
- [ ] `npx tsc --noEmit -p tsconfig.app.json` adds no new error.
- [ ] No unrelated changes, no debug logs, no commented-out code.
- [ ] Screenshots or a recording for every UI change, light and dark.
- [ ] Self-reviewed the diff line by line.
