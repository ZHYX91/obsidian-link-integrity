# Changelog

This changelog records notable repository changes to Link Integrity. Version entries are based on
the repository manifest, version tags, and commit history. A tag identifies a source
revision; it does not by itself prove that a GitHub Release was published, that the plugin was
accepted into the Obsidian community directory, or that any Vault was updated.

## Unreleased

## [0.5.11] - 2026-12-05

- Stop waiting for pending incremental reads and cancel a rebuild waiting for them when the plugin unloads. Restarted indexing can proceed before an obsolete read finishes.
- Keep links to filenames containing literal percent escapes distinct from links to decoded filenames.
- Keep broken-link hints visible when renaming the note open in Reading View.
- Keep only one current-note diagnostic dialog when the command is invoked repeatedly while indexing.
- Improve the contrast of stale or failed scan warnings, confidence labels, and rule validation messages.

## [0.5.10] - 2026-11-30

- Keep missing-heading and missing-block results current when file registration sees new target metadata before the target's own change event.
- Use the text displayed in Reading View for current-note diagnostics. A result from an older view or text cannot move the editor selection.
- Keep pending edits when a file prevents an incremental index update. Correcting the file retries the batch and restores current diagnostics.
- Keep current-note diagnostics in the active Markdown tab when you switch tabs during a scan or a jump.
- Leave modified tab-navigation shortcuts available to Obsidian in both settings and the sidebar.
- Explain when the first scan begins and how no-incoming files, expected isolation and missing headings are shown in all twelve guides.

## [0.5.9] - 2026-11-25

- Sort complete source-folder groups by broken-link count before splitting results into pages.
- Keep both open sidebars current when they show different results, and compute the isolation lists together.
- Refresh results after folder moves, deletions and imports. Preserve large batches of file changes when a conflicting edit requires a retry.
- Recognize mixed-case Markdown extensions in body diagnostics and keep reading-view hints tied to their current note.
- Show a translated scan failure summary with expandable error details and a readable retry button on narrow sidebars.
- Keep focus and expanded file-type groups when switching sidebar views or filters. Keep the remaining draft and editing position when adding or removing naming patterns.
- Keep the selected settings tab visible when opening, resizing or loading a long settings page. Improve touch targets, selected-tab contrast and keyboard navigation.
- Expose native settings names and switch states to screen readers. Keep keyboard focus after editing settings and distinguish repeated broken links by their location.
- Wrap long translated fields in narrow panes, clarify index counts and Arabic number forms, and explain where periodic-note rules are configured.

## [0.5.8] - 2026-11-22

- Keep the cursor in place when the active definition of a reference-style Markdown link has changed since the diagnostic was indexed.
- Keep link and comment delimiters within each YAML property value or list item. Preserve links after an unfinished `[[` in notes and Canvas text.
- Preserve single-reference ignores on property links as the native metadata cache becomes available, and exclude YAML property names from diagnostics.
- Keep real links in multiline YAML properties and exclude YAML comments from broken-link results, including with indented delimiters and CR line endings.
- Include metadata changes received during the first scan before showing its results.
- Keep synced settings and rules when another device edits the configuration while the plugin is running.
- Recheck links to notes with compound file extensions after graph rule changes. Classify extensionless files consistently in root and nested folders and keep ambiguous legacy target ignores paused.
- Preserve case-sensitive glob rules and require review when a saved file-type condition is unreadable.
- Keep the selected periodic-note folder when a new path is invalid, and support marking deeply nested folders as expected isolated.
- Keep regular-expression text in Bases formulas out of broken-link and isolation results.
- Show hidden settings tabs with theme-accented scroll arrows that release their space when hidden and keep the current settings page selected.

## [0.5.7] - 2026-11-21

- Let the Community build use its npm version while continuing to verify the Node 22 runtime and build integrity.

## [0.5.6] - 2026-11-21

- Resolve table links with escaped alias separators, including in Canvas text cards.
- Keep formulas out of the link graph and retain diagnostics for real links near prices, math and opening horizontal rules.
- Make the index details card easier to recognize as expandable with a theme-accented arrow.

## [0.5.5] - 2026-11-20

- Preserve scroll position, keyboard focus, and open groups while editing periodic-note presets.
- Keep the selected dropdown labels visible when settings first open or move to another window.
- Refresh the current-note diagnostic command name when the plugin language changes without registering duplicate commands.
- Preserve Canvas background image paths beginning with a literal `#` so existing images contribute connections and missing images are reported as broken links instead of high-confidence isolated results.
- Keep index status and retry controls visible while allowing detailed counts to be expanded for the current settings session.
- Show localized validation messages and file counts in expected-isolation rule previews. Editing a rule or closing the settings discards outdated preview results.
- Use the correct broken-link count wording on both regular and expected isolated files in the sidebar.
- Reduce repeated work when scanning long notes, grouping isolated files and previewing broad ignore rules. Disabled in-note hints remain idle in the editor and reading view.

## [0.5.4] - 2026-11-09

- When following Obsidian’s language, honor explicit Simplified or Traditional Chinese scripts before region and ignore locale extensions.
- Stop matching old reference ignores by position so changing a link target cannot hide the new reference. Keep unidentifiable rules and their notes paused, explain how to select the reference again, and import existing semantic rules once without navigation metadata.
- Match whole-target ignores by exact Vault file identity across relative paths, note-extension spelling, headings/blocks, previews and incremental file creation. Preserve host-selected targets and exact Canvas paths without folding file-name case or removing literal hashes.
- Pause old target rules whose missing source context makes the target ambiguous; retain their text and notes, and require explicit full-path confirmation plus a fresh preview. Missing short-name targets remain available for single-reference ignores.
- Save the target-rule conversion as a one-time settings migration, and keep unknown path markers paused across edits and reloads until the full path is confirmed.

## [0.5.3] - 2026-11-02

- Update the development-only minimatch dependencies to 11.0.4 with reviewed legacy lint-call adaptations and installed-caller regression checks.

- Resolve Canvas file cards and background images by their exact Vault paths so another folder's same-named file cannot hide a broken reference or gain an incorrect graph connection; keep Canvas text link matching unchanged.

## [0.5.2] - 2026-11-01

- Exclude HTML attribute tokens and Markdown reference metadata from link indexing while retaining visible body links and supplementing incomplete host caches.
- Preserve authored link destinations, container code boundaries and incremental graph results.
- Keep tab activation and keyboard focus correct when asynchronous focus changes are cancelled or superseded.

## [0.5.1] - 2026-10-25

- Exclude HTML comments, raw HTML code and fences inside quotes or lists from Canvas and fallback Markdown indexing, including their graph connections and isolation results.
- Disable expected-isolation rules with malformed naming-condition containers instead of broadening their matches; keep the invalid condition available for correction.
- Serialize and coalesce development static-asset synchronization, use unique temporary files, and wait for accepted writes during shutdown.
- Align architecture documentation with change-scoped desktop and Android acceptance.

## [0.5.0] - 2026-10-25

- Keep ignore-rule edits in drafts until a current preview is reviewed and saved; cancel obsolete previews when the rule or index changes.
- Label all rule controls and show affected files and distinct connections before advanced exclusions are applied.
- Preserve unsaved, invalid, and newly added rule drafts across settings redraws and pagination; refuse saves when the underlying rule changed or was removed.
- Expire rule Undo after subsequent edits and recompute graph connections when an effective graph-exclusion rule changes, including query-only rules.
- Follow the original file when undoing expected-isolation changes after a rename, preserve unrelated markers, and refuse a replacement file at the old path.
- Stop accepting new settings writes after unload while settling saves already accepted before closure.
- Explain the rule workflow in all twelve README languages, restore missing setup and diagnostic-command steps, and correct misleading body-hint translations.
- Separate ignore-rule editing and preview ownership from the general settings renderer.

## [0.4.3] - 2026-10-24

- Preserve real links between escaped Markdown backticks while keeping actual code spans excluded.
- Keep confirmed body diagnostics for Vault targets containing literal percent signs.
- Confirm URI-encoded Markdown destinations against the host's decoded missing-file keys so their body hints agree with sidebar diagnostics.
- Clear and revalidate body hints when the current source changes without changing its text, including renames and cancelled asynchronous proofs.
- Clarify advanced connection-exclusion rules, isolation examples and mobile testing boundaries across all twelve README languages.
- Patch development dependencies and include a fresh dependency audit in the release check.

## [0.4.2] - 2026-10-21

- Remove the unused direct js-yaml development dependency while retaining its patched version for ESLint's transitive dependency.
- Add localized User guide and Report an issue links in General settings, and explain how to enable and inspect hints in note text.
- Align language navigation, translated sidebar names, and ordinary control cursors with the other plugins.
- Check navigation CSS declarations through CSSOM instead of their textual order, while retaining the existing browser layout regressions.

## [0.4.1] - 2026-10-18

- Add Arabic translations and right-to-left layout across settings, results and current-note diagnostics.
- Clarify interface wording across all twelve supported languages without changing link or isolation semantics.
- Preserve mixed-language diagnostic targets, navigation and focus when selecting a language independently of Obsidian.

## [0.4.0] - 2026-10-12

- Add optional warning-colored waves for confirmed missing file, heading and block references in editor and reading views, with a read-only current-note diagnostic command. Body hints default Off, including upgrades with missing fields.
- Prove current saved text, explicit body syntax and metadata before marking links; preserve native navigation and skip ambiguous third-party/FakeLink anchors.
- Filter accurately positioned cached references in comments and code using the shared source mask; keep native reference-style links and Frontmatter semantics. Preserve reading-view warning waves above the host's unresolved-link and hover styles.
- Remove potential-mention matching, inline suggestions, manual queries, reverse lookup, candidate picking, link creation and its dedicated Undo. Legacy mention settings are ignored; existing real links are never rewritten or restored.
- Retain Broken links/Isolated files diagnostics, ignore/expected-isolation Undo, three imperative settings tabs and manual-install ZIP assets.

## [0.3.0] - 2026-10-12

- Add local potential mentions for Markdown titles and aliases, with same-name, contained and crossing candidates retained.
- Add opt-in dashed body hints in editing and reading views, current-note/cursor queries and explicit reverse lookup with progress and cancellation.
- Create one selected real link through the official Obsidian generator after exact editor/source/target revalidation, with conservative immediate Undo.
- Keep potential mentions separate from graph connections and isolation diagnostics; protect existing links, properties, code, comments, HTML, math, URLs and tags.
- Preserve result focus when the sidebar opens in a separate Obsidian window.

## [0.2.10] - 2026-10-09

### Improved

- Explain isolated files, no-incoming-link filters, and expected isolation with concrete examples in the guides and localized settings help.

### Security

- Update development dependencies source-map-js, fast-uri, and Moment to patched versions while retaining the current lint tooling.

## [0.2.9] - 2026-10-03

### Security

- Refresh locked `brace-expansion` transitive dependencies to patched 1.x, 2.x, and 5.x lines without forcing incompatible major versions.

### Changed

- Update development dependencies and cover settings-control commit failures and future-schema protection.
- Repair release-history links and add structured bug and feature request forms.

- Rebase the production bundle budget on the reviewed 0.2.8 runtime size after the intentional YAML parser addition, retain about 25% growth room, and report remaining headroom explicitly.
- Run dependency auditing independently from the canonical repository verification job so a newly published advisory does not hide test, coverage, benchmark, and bundle evidence.

### Improved

- Rewrite public README copy across all 11 languages and simplify user-facing ignore-rule terminology while preserving the same product behavior.
- Polish the synchronized Chinese/English product, UX, architecture, and testing documents where internal implementation jargon was not necessary.

## [0.2.8] - 2026-09-24

### Fixed

- Keep long rule editors scrollable in short windows so preview results and Save remain reachable.
- Parse empty, adjacent, and CRLF fenced code without losing real links or indexing code as links.
- Restrict Bases references to formula fields and complete static link arguments; omit unavailable decoded YAML coordinates instead of reporting incorrect positions.
- Preserve naming conditions across rule preview, save, and reload, and disable invalid persisted rules without broadening their scope.
- Match regex and glob rules without native backtracking, with bounded compiled state counts.
- Stop accumulating events indefinitely when the first index baseline fails.
- Expose available non-Markdown source locations and label advanced rule controls for accessibility.
- Update the development dependency on js-yaml to the patched version and audit dependencies in CI.

### Improved

- Remove inactive declarative settings bridges while preserving the imperative tabbed settings surface.

## [0.2.7] - 2026-09-20

### Fixed

- Bound unsuccessful Markdown destination scans, respect escaped openers, and support nested destinations.
- Keep ignore previews consistent with actual filtering when links move or contain heading and block targets.
- Locate YAML properties using syntax ranges and show Canvas node identifiers alongside text-node line numbers.
- Preserve logical sidebar focus across result replacement and use native disclosure semantics.
- Keep graph-policy updates atomic across rebuilds, incremental changes, and lifecycle transitions.

### Improved

- Schedule broad ignore previews and fallback link extraction, cancelling superseded previews and restarting counts when the index changes.
- Present filenames before paths and location details; create settings ignore rules disabled and label whole-file target ignores explicitly.

## [0.2.6] - 2026-09-13

### Fixed

- Preserve source-file expansion in the broken-link folder view across searches and index rebuilds.

### Improved

- Reuse isolation counts while searching instead of rescanning hidden results.
- Yield during incremental result merging and discard superseded calculations before publishing results.

## [0.2.5] - 2026-09-09

### Improved

- Schedule incremental indexing and sidebar calculations in browser task slices, publishing complete index updates atomically while sharing unchanged data.
- Keep ordinary body edits local when target metadata is unchanged, and update diagnostics and isolation from changed sources and graph endpoints.
- Reuse unchanged result rows and view models, separate progress updates from result rendering, and defer presentation work for hidden tabs.

### Fixed

- Keep expected-isolation controls readable in narrow sidebars and hide saved-state and retry controls when they are not needed.
- Mark inactive result counts as pending after index changes until their projection is refreshed.

## [0.2.4] - 2026-09-06

### Fixed

- Distinguish no search matches, filtered-out results, and no findings in the current check scope.
- Add a Clear search action that restores search focus while preserving filters and folder expansion.
- Avoid claiming that every link resolves or every file is connected when a check is incomplete or results are hidden.

## [0.2.3] - 2026-09-06

### Fixed

- Keep sidebar search focused while typing and refreshing the index, including selection replacement and IME composition.
- Retain collapsed isolated folders, broken-link groups, and expanded file-type filters during sidebar updates.

### Changed

- Update development dependencies and use attested tag-triggered releases with optional host acceptance.

## [0.2.2] - 2026-08-31

### Changed

- Emphasized the active Broken links or Isolated files sidebar tab with a semibold label while
  preserving its accent underline.

## [0.2.1] - 2026-08-28

### Changed

- Refreshed public documentation and Community Directory screenshots to match the current plugin,
  installation path, and release boundaries without embedding stale candidate evidence.
- Clarified that Link Integrity keeps its three-tab imperative settings surface and that mobile
  release acceptance requires current Android emulator evidence while treating physical-device
  evidence as a separate optional claim.
- Strengthened local release-version validation so an existing version tag must point to the exact
  candidate revision, and reduced routine dependency-update noise.

## [0.2.0] - 2026-08-25

### Added

- Added cancellable full-rebuild and staging-replay workers so obsolete lifecycle generations stop
  claiming Vault sources and cannot publish stale results after a restart.
- Added versioned occurrence identities with legacy matching and source-path migration for persisted
  occurrence-ignore rules.

### Changed

- Recompute graph edges directly from stored source snapshots when graph-contribution rules change,
  without rereading or reparsing Vault files.
- Restored tabbed settings navigation and made the active section visually distinct across supported
  Obsidian layouts.
- Renamed the canonical product and UX contracts to `product-requirements.*.md` and
  `ux-spec.*.md`, and aligned the repository's runtime, documentation, and release governance.

### Fixed

- Accept valid JSON Canvas documents that omit the optional `nodes` array while continuing to
  reject a present non-array value.
- Apply CommonMark-style equal-length and multiline backtick code-span masking without allowing
  code spans or Obsidian comments to consume one another's delimiters or cross fenced code blocks.
- Keep the one-shot Metadata Cache readiness listener after the bounded startup fallback and run
  one all-source correction when the host-wide `resolved` signal arrives later.
- Keep occurrence-ignore rules stable across line shifts and source-file renames while accepting
  legacy persisted identities.
- Exclude fallback link-like text from non-content regions so diagnostics do not report false
  broken-link occurrences.

## [0.1.1] - 2026-08-09

### Added

- Added bounded, read-only index diagnostics for aggregate file, source, occurrence, pending-event,
  full-rebuild, and incremental-batch status.
- Added localized index-detail UI and automated coverage for diagnostics lifecycle and privacy
  boundaries.

## [0.1.0] - 2026-08-09

### Added

- Established the first tagged Link Integrity baseline for local broken-link and isolated-file
  diagnostics across supported Obsidian file sources.
- Added incremental index maintenance, expected-isolation and ignore rules, desktop/mobile-aware
  sidebar and settings UI, multilingual documentation, automated release checks, and scale
  benchmarks.

[Unreleased]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.11...HEAD
[0.5.11]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.10...0.5.11
[0.5.10]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.9...0.5.10
[0.5.9]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.8...0.5.9
[0.5.8]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.7...0.5.8
[0.5.7]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.6...0.5.7
[0.5.6]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.5...0.5.6
[0.5.5]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.4...0.5.5
[0.5.4]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.3...0.5.4
[0.5.3]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.2...0.5.3
[0.5.2]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.1...0.5.2
[0.5.1]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.5.0...0.5.1
[0.5.0]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.4.3...0.5.0
[0.4.3]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.4.2...0.4.3
[0.2.10]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.9...0.2.10
[0.2.9]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.8...0.2.9
[0.2.8]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.7...0.2.8
[0.2.7]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.6...0.2.7
[0.2.6]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.5...0.2.6
[0.2.5]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.4...0.2.5
[0.2.4]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.3...0.2.4
[0.2.3]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.2...0.2.3
[0.2.2]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.1...0.2.2
[0.2.1]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.0...0.2.1
[0.2.0]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.1.1...0.2.0
[0.1.1]: https://github.com/ZHYX91/obsidian-link-integrity/tree/0.1.1
[0.1.0]: https://github.com/ZHYX91/obsidian-link-integrity/tree/0.1.0
[0.4.0]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.3.0...0.4.0
[0.3.0]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.2.10...0.3.0
[0.4.1]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.4.0...0.4.1
[0.4.2]: https://github.com/ZHYX91/obsidian-link-integrity/compare/0.4.1...0.4.2
