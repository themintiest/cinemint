# Cinemint

Offline desktop app for writing screenplays, Vietnamese first. Tauri 2, React, TypeScript, Vite, pnpm. Each screenplay is one `.scrx` JSON file that the writer owns. GPL-3.0-or-later.

**Current stage: milestone 1 (Foundation), with spike B in parallel. The writer can type, change lines between the nine elements, save with Save and Save As, open a saved file, and start a new screenplay.** Update this line when the stage changes.

## Sources of truth

- `docs/SPEC.md` is the product and architecture spec. It is long: list its headings with `grep -n '^#' docs/SPEC.md`, then read only the sections the task touches.
- Labels in the spec: **Decided** means build on it, and only the owner can change it. **Proposed** means follow it unless you find a problem, then say so. **Deferred** means do not build it.
- `docs/mockup/layout-and-colors.md` has sizes and colors. `docs/mockup/cinemint-mockup.html` shows layout and behavior: open it in a browser, and do not read the file (over 600 KB, embedded fonts). Copy no code from it.
- If these disagree, the spec wins. If the spec contradicts itself or leaves out something that affects behavior, ask. Do not invent product rules.
- When a decision changes, update the spec in the same change: the section itself and the decision table in section 10.

| Working on | Read in the spec |
|---|---|
| Milestones, acceptance, spikes | 9.1 to 9.3 |
| Enter, Tab, shortcuts, undo | 3.1, 3.6 |
| Hints, autocomplete, find | 3.2 to 3.4 |
| Main window, Settings | 3.8, 3.7 |
| Elements, IDs, text storage | 4.2 to 4.5 |
| File format, saving, conflicts | 5.1 to 5.3 |
| Fonts, page layout, export | 6.1 to 6.4 |
| Folders, dependencies, ports | 7.2 to 7.5 |
| Translations, colors | 7.6, 7.7 |

## Structure

The full tree is in section 7.2 of the spec.

- `src/app/`: startup and layout; connects the features in `composition.ts`
- `src/core/`: the rules of a screenplay, in plain TypeScript; imports nothing outside itself
- `src/features/<name>/`: one folder per feature; a feature never imports another feature
- `src/platform/tauri/`: implementations of the ports; the only place that imports Tauri
- `src/shared/`: interface components, translations and color tokens

`src-tauri/` holds the Rust side: file writes and PDF rendering.

## Rules by area

Files in `.claude/rules/` load when you open a matching file. Before you create the first file in an area, read its rule file yourself.

| File | Covers |
|---|---|
| `architecture.md` | Dependencies, ports, when to add a layer |
| `typescript.md` | Naming and code style |
| `editor.md` | Vietnamese input, undo, Tiptap |
| `file-format.md` | `.scrx` files, saving, IDs |
| `export.md` | Page layout, PDF, Fountain, Final Draft |
| `ui.md` | Translations, colors, look |
| `testing.md` | What to test and how |

These four matter in every task:

1. Never lose the writer's work. Never overwrite a changed file without asking.
2. Never change the structure of the `.scrx` file without the owner's approval.
3. Never change text while the writer is typing Vietnamese.
4. No visible text and no color values inside components.

## Scope

- Build only the current ticket. The MVP is section 2.1; milestones are in 9.2.
- Story pages, script breakdown, the shot list, notes, dual dialogue, import and revisions come after the MVP. Add no fields, folders or interfaces for them now. Section 4.6 lists the only preparations allowed.
- Spike code is throwaway. Keep it out of `src/` and do not grow it into the real feature.

## Dependencies

- Check current documentation for Tauri, Tiptap, Tailwind and Typst instead of relying on memory.
- Give the reason for each new dependency, and check that its license works with GPL-3.0-or-later.
- Do not add `@tiptap-pro` packages. Do not commit Courier New or any other proprietary font.

## This repository is public

- `docs/`, `.claude/` and `.scratch/` are in the private repository `cinemint-docs`. Commit spec and ticket changes there. Checks and CI must not depend on them.
- Tickets are files in `.scratch/`, versioned only in the private `cinemint-docs`. This repository ignores them: never add them here, and do not quote them in commits, pull requests or docs.
- Do not commit the first writer's brief or anyone's real screenplay. Write sample scripts for tests.
- Do not commit secrets or signing keys.

## Commands

| Command | Does |
|---|---|
| `pnpm check` | Runs every check below, and stops at the first that fails |
| `pnpm check:types` | TypeScript, including unknown translation keys |
| `pnpm check:lint` | ESLint, including import order and literal interface text. It finds text only in components (`.tsx`), so keep interface text out of `.ts` files by hand |
| `pnpm check:format` | Prettier and `cargo fmt`; Markdown is formatted by hand |
| `pnpm check:deps` | Dependency rules 1 to 3 of spec section 7.3, in `.dependency-cruiser.js` |
| `pnpm check:colors` | Color values and palette names outside `src/shared/theme`, in `scripts/check-colors.js` |
| `pnpm check:licenses` | Licenses of all npm packages, in `scripts/check-npm-licenses.js`, and Rust crates, in `src-tauri/deny.toml` |
| `pnpm test` | Builds the bridge to the file commands in Rust, `src-tauri/examples/file_store_bridge.rs`, then runs Vitest, including equal keys in `vi.json` and `en.json`, and the contrast of the color tokens. Files named `*.browser.test.tsx` run in a real browser, for focus, selection and input methods: WebKit on macOS, otherwise Chromium, and both with `ALL_BROWSERS=1` |
| `pnpm test:browsers` | Installs the two browsers for `pnpm test`; needed once, and after an update of `playwright` |
| `pnpm check:rust` | Clippy and `cargo test` |
| `pnpm format` | Fixes formatting; `pnpm check:lint --fix` fixes import order |
| `pnpm app:dev` | Starts the app in development |
| `pnpm app:build` | Builds the app and its installer |

GitHub Actions calls `pnpm check` on Windows and macOS for each pull request, and defines no checks of its own. `.github/workflows/build.yml` builds the installers only when started by hand, on any branch. Pull requests and merges never build them. Section 8.1 of the spec says when to build by hand. Report an installer that nobody has opened on a real Mac as "built, not tested on macOS". Add a new check to `pnpm check`, and list it here.

TypeScript stays on 6.0 until `typescript-eslint` supports 7.

## Done means

- All checks pass. Never skip or weaken a test to get there.
- The summary says what was not tested, especially on macOS or with a real input method.
- Code, comments, commits and docs are in English.
- Commit messages follow Conventional Commits, such as `feat: add scene list` or `fix: keep scene ID on split`.

## Agent skills

### Issue tracker

Tickets are local markdown files under `.scratch/<feature-slug>/`, never GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels, recorded as a `Status:` line in each ticket. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: the glossary is section 4.1 of `docs/SPEC.md`, and decisions are in section 10. See `docs/agents/domain.md`.
