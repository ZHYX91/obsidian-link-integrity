---
source_language: zh-CN
translation_of: ux-spec.zh-CN.md
translation_status: synced
---

# Link Integrity — UX specification

See the [shared plugin interface](https://github.com/ZHYX91/obsidian-property-order/blob/main/docs/shared-ui.md) for cross-plugin interaction and visual conventions.

## 1. Interaction goals

Link Integrity is a read-only diagnostic tool. The interface helps a user understand a problem and navigate to its source or target; it does not offer bulk deletion, automatic rewriting, or imply that a file is safe to remove. Counts and labels preserve these distinctions:

- A broken link is recorded for each individual reference; repeated references remain individually navigable.
- An isolated file is determined from the valid explicit connections between files.
- Expected isolated is a separate user-rule state, not an invented graph connection.
- “Isolated · N broken links” is low confidence and must not appear as a high-confidence cleanup candidate.
- Candidate scope, diagnostic visibility, and graph contribution are independent concepts.

Desktop and mobile use the same product semantics. A narrow layout may rearrange controls, but it must not hide critical state or change the meaning of a count.

Keyboard and screen readers use the setting name shown in each row. Switches have one tab stop and expose their current state. Ordinary setting changes keep the existing control in place. A language redraw preserves scroll position and returns focus to the same setting. Broken-link buttons announce the source, reference, location and reason. Row menus identify their reference or file.

## 2. Sidebar information architecture

The sidebar starts with the two business tabs. It does not repeat the plugin title or keep a permanent refresh/settings action row. Plugin settings are entered through Obsidian's plugin settings page. The tabs are:

1. **Broken links**, with the number of currently visible problems.
2. **Isolated files**, with the main result count, excluding expected isolated files by default.

The ready state consumes no permanent status row. Progress appears only while scanning; stale or failed state appears contextually in the current panel with a Scan again action and expandable error details. With no usable index, opening the sidebar starts the first complete build automatically while retaining a discoverable Build index action. A full-rebuild failure must never replace the most recent trustworthy result with an empty list.

In narrow sidebars or with large interface text, Scan again can wrap below the summary and error details so the message stays readable.

Result DOM is bounded to 100 problem rows or files per page. Previous/next controls preserve access to the complete filtered and sorted result set; badges show full-result counts and the range label identifies the current page. After an index change, an inactive tab whose results have not refreshed shows a pending marker instead of presenting an old count as current. Changing search, sort, grouping, view, mode, expected-isolation visibility, or file-type filters returns to the first page.

The search input keeps its DOM identity, focus, and caret during typing, selection replacement, and index notifications. IME composition retains unfinished text and publishes the query after composition ends. After a view, grouping, sort or mode change, keyboard focus follows the same toolbar control. Unchanged toolbar controls survive index notifications. Changing a temporary file-type filter keeps its category open and keyboard focus on the control used. Expansion choices for isolated folders, target/source groups, and file-type filters belong to the sidebar session: they survive refreshes and temporary filtering and are released when the sidebar closes. Broken-link source-folder expansion paths are stored separately as interface preferences.

Empty states distinguish no search matches, no results after filtering, and no findings in the check scope. A search query shows “No matching broken links / isolated files” with a Clear search action; it clears only the query, returns to the first page and restores search focus while preserving filters and expansion state. Empty results caused by file-type filters or hidden expected isolated files suggest adjusting filters. The advanced no-incoming mode refers to files or filtered results, never an absence of isolated files. A no-findings state requires a completed check and a known projection; it does not claim that every link resolves or every file is connected.

Toolbar hierarchy follows interaction frequency: search receives the primary available width, and list/tree or grouped/list uses equal-width primary view segments. The grouped main button immediately returns to the last-used grouping, while its separate arrow opens a host-native select for target, source file, or source folder. A compact native `Sort · current value` select appears only when the active view has a user-comprehensible ordering. A narrow sidebar may wrap controls and increase touch height, but it does not stretch sorting into a full-row button with the same weight as the view switch. Menu options state the ordering explicitly, such as by path, file name, or modified time; the compact label only reports the current value.

### 2.1 Broken links tab

Results are grouped by link target by default, with source-file grouping, source-folder grouping, and an individual-reference list as alternatives. Group selection is contained in the primary switch and uses compact labels such as “Group · Target / Source / Folder”; menus, tooltips, and accessible names use the full terms instead of relying on the compact labels. Source-folder mode builds a tree only from real source paths and never guesses a folder for a missing target. A folder count is the number of problems in its subtree, while a file count is the number of problems in that source file. Sorting applies to all filtered results before pagination. A folder with 60 problems in each of two subfolders therefore comes before a sibling with 100 problems.

The source-folder tree collapses deeper hierarchy by default, offers Expand all and Collapse all, and persists folder expansion state. A collapsed branch does not materialize descendant result DOM. Path sort compares sibling paths; problem-count sort compares subtree or source-file problem counts. Target, source-file, and source-folder grouping each expose name/path and problem-count ordering with labels specific to the current object. The individual-reference list remains ordered by source location and hides the sort control. The summary reports targets, source files, or source folders for the active grouping, while list mode reports only the number of problems.

- Missing files, headings, and blocks have distinct labels.
- When a file exists but its subpath is missing, the target file can still be opened while retaining the subpath diagnostic.
- After opening the source, the sidebar checks that the current editor still contains the link at the indexed location. Moving its text into a code block or replacing its YAML value leaves the cursor where the host opened the note. Rapid selections in one pane honor the latest click, including when the host is still opening the previous file. Other panes navigate independently. Frontmatter, Canvas, and Bases fall back to opening the source file when the host API cannot provide a stable exact position, with a lightweight notice exposing any available Canvas node ID and line/column; merely opening the file must not masquerade as precise navigation.
- A row menu creates a result-hiding shortcut rule for its explicitly named current reference, entire target, or source. Completion shows the match count and offers immediate Undo; this menu has no graph-contribution exclusion action. Custom matching scopes use the settings draft editor and its preview-before-save workflow.

Search, grouping, sorting, and “show ignored” affect only the current projection, never the graph.

### 2.2 Isolated files tab

Users can switch between a list and folder tree. The list can sort by path, name, modification time, or broken-outgoing-link count. The folder tree stays in deterministic path order and hides sorting; returning to the list restores its saved sort. Results distinguish:

- Regular isolated: no valid incoming or outgoing connection to another existing Vault file.
- Low-confidence isolated: still isolated, but containing one or more broken outgoing links.
- Expected isolated: matched by an enabled expected-isolation rule and excluded from the main count and high-confidence projection by default.

“Show expected isolated files” is an advanced viewing option. When enabled, expected items retain a separate badge and cannot be mixed indistinguishably with regular results. Expected-isolation rules never hide their broken links.

The row menu of a regular isolated file offers “Mark as expected isolated.” The action writes plugin settings only, changes no Vault file, and immediately offers Undo. Each folder row in the folder tree has a separate action menu for marking only that folder or that folder and its descendants as expected isolated. It creates an existing folder rule rather than a second folder-list mechanism and also offers Undo. An exact-path expected item can be unmarked from its row; an item matched by a rule remains managed by that rule. The Expected isolation settings area lists individual files first, with Open, Remove, and missing-path status, followed by “Folders and rules” and the periodic-notes preset.

“Files with no incoming links” is an advanced projection only and explicitly differs from the default isolation definition.

## 3. File-type filtering

Settings persist the default candidate types; sidebar selection is only a temporary query filter. The first- and second-level hierarchy is:

- Obsidian files: Markdown, Bases, and Canvas.
- Images: JPEG, PNG, TIFF, GIF, WebP, AVIF, BMP, SVG, HEIF/HEIC, and related families.
- Audio: FLAC, M4A/AAC, MP3, OGG, WAV, WebM, 3GP, and related families.
- Video: MKV, MOV, MP4/M4V, OGV, WebM, and related families.
- Fixed-layout files: PDF.
- Other attachments: preset families and custom extensions.

Extension matching is case-insensitive, and aliases are combined into one format family. A first-level category supports select all, clear, restore defaults, and an indeterminate state; the second level is available only when fine control is needed. A format such as WebM that participates in more than one media category retains every category identity so a secondary filter cannot lose it.

After filtering, the count is shown as “visible / configured-scope total” so temporary hiding is not mistaken for a graph recalculation.

## 4. Settings interface

Settings use the plugin-rendered top-tab surface on every supported Obsidian version and contain three tabs: General, Broken links, and Isolated files. Declarative settings remain disabled because they bypass this layout. All tabs share one settings model, value sources, and side effects.

When settings tabs extend past the visible row, accent-colored arrows show which way to scroll. Each click reveals the nearest clipped tab on that side and keeps the current settings page open. The arrows disappear when all tabs fit.

### 4.1 General

- Language: Follow Obsidian or one of 12 bundled languages.
- Help and support: open the user guide in the resolved interface language or the issue form.
- Default sidebar tab and optional scan on startup. Startup scanning is off by default; restoring an open sidebar or enabling in-note hints can still start indexing when the vault opens. Opening the sidebar or diagnosing the current note starts indexing on demand.
- Link-index status and a manual rebuild action for recovery or complete verification, not routine refresh. The status summary stays compact, while a collapsed-by-default Index details disclosure shows Vault files, analyzed sources, link references, pending updates, and completion time plus duration for the latest full rebuild and incremental batch. A failure may expose its latest error inside the details, but never a Vault name, file path, or note content. Disclosure state is not persisted.

A language change updates plugin UI immediately. Follow Obsidian retains the stable internal value `auto`, while user-visible wording states the host relationship. Settings, sidebar results and plugin dialogs identify the selected language and reading direction for assistive technology. Settings labels, keyboard navigation, and status text use the selected locale. All 12 bundled catalogs cover every stable message key at compile time without being completed by an English spread, and an internal key is never exposed.

Language choices and README navigation use the same native-name order: English, 简体中文, 繁體中文, 日本語, 한국어, Deutsch, Français, Español, Português (Brasil), Русский, Tiếng Việt, العربية. Localized guides use their actual sidebar labels rather than requiring the English names. Ordinary controls respect the host cursor preference.

### 4.2 Broken links

- Default grouping and sorting.
- Visible diagnostic kinds.
- Broken-link ignore rules and match previews.
- A diagnostic option to show ignored results.

### 4.3 Isolated files

- Default candidate categories and format families.
- Default list/tree view and sorting.
- Isolated-candidate ignore rules.
- Individual expected-isolated files, expected-isolation rules, and the periodic-notes preset.
- Advanced expected-isolated and no-incoming projections.
- Advanced graph-contribution exclusions, with a pre-save warning that they can create false isolated results.

## 5. Rule editing and previews

Ignore rules use expandable draft editors; expected-isolation rules use modal draft editors. Both provide a match count and bounded samples, and an older asynchronous result must not overwrite a newer edit.

Ignore-rule scope, matcher, and value controls have visible associated labels. Unsaved raw input and expanded state survive another rule’s Save and settings-tab changes. A redraw invalidates previews without discarding drafts. Closing the settings surface ends the draft session. Edits and enablement changes affect only the draft. A successful preview binds the complete normalized draft to a ready index revision before Save becomes available. Any field change, index change, or settings closure cancels obsolete work and invalidates old counts; Save also rechecks that another action has not changed the persisted source rule. Cancel restores the current saved rule, and cancelling a new rule leaves no settings entry. Without a ready index, the editor directs users to build one in General settings. Advanced exclusions show their warning immediately. The preview distinguishes hidden results, excluded candidates, and changed graph connections, with affected files and distinct directed connections. A disabled rule’s preview describes potential matches, not an active effect.

Saved expected-isolation rules default to compact summary cards with enablement, name, scope summary, and an edit entry instead of exposing the complete rule engine inline. The add entry first offers periodic-notes, folder, naming-pattern, and advanced-custom intents; periodic notes moves to the dedicated preset, while the others open a modal draft editor. The editor automatically debounces previews for the draft and commits settings only on Save; Cancel, Escape, or dismissing the backdrop discards the draft. Rule deletion lives inside the editor and is not presented as a peer primary action beside preview controls.

An expected-isolation rule has a name, enabled state, and combined conditions:

- file type or format family;
- exact or recursive folder scope;
- date-format, glob, or advanced regular-expression patterns against a basename or full path.

Different condition groups are combined with AND, while naming patterns inside a group are combined with OR. Advanced regular expressions use a bounded state-set matcher, so nested and ambiguous repetitions do not trigger native backtracking. Overlong patterns, excessive repetition counts or compiled state counts, invalid flags, backreferences, and lookaround fail validation before preview and disable Save. Existing settings that no longer satisfy this contract disable the whole affected rule on load instead of silently dropping a condition. Rule-kind, match-target, pattern, and flags controls all have accessible names and are associated with validation feedback. The periodic-notes preset provides configurable daily, weekly, monthly, quarterly, and yearly patterns: `YYYY-MM-DD`, `GGGG-[W]WW`, `YYYY-MM`, `YYYY-[Q]Q`, and `YYYY`. It creates Link Integrity rules only and never reads Chrono Notes data or code.

An ignore rule states its actual scope: hide broken diagnostics, exclude isolated candidates, ignore an entire target file, ignore one specific reference, or exclude matching links from connection analysis. Disabling or deleting a rule recalculates the affected results from the same authoritative index. Old single-reference rules whose original link cannot be identified explain why they are paused and direct users to choose “Ignore this reference” again in the sidebar. The original identifier and note remain available; merely enabling a checkbox cannot restore positional matching. A failed save retains the original rule and draft.

## 6. Saving, errors, and recovery

Settings use a serialized, coalescing save queue. The ordinary saved state does not consume a permanent row; status appears only while a save is scheduled, active, or failed:

- Rapid edits may coalesce, but a write that already started is not silently cancelled.
- A failed save retains pending in-memory settings and exposes Retry.
- External changes reload the settings in the running plugin. Saving applies edited fields and rule IDs to the latest file through an atomic update. Concurrent edits to the same field retain the local edit.
- A future-schema `data.json` is write-protected so an older plugin cannot overwrite a newer format.
- Rule Undo applies only while the stored rule still matches that action’s applied receipt; later edits expire the old Undo. Expected-file Undo follows a legitimate rename of the original TFile and refuses changed identity or current marking state. Undo changes only the corresponding settings entry and never implies that Vault content changed.

Scan errors and settings-save errors are separate states and are presented independently. Error text offers a next step instead of exposing only an internal stack. Disabling the plugin cancels pending incremental reads and scans, including a full scan waiting for earlier incremental work. Re-enabling does not wait for obsolete reads or publish their results. Cancellation also works in supported mobile WebViews without `AbortSignal.any`; replay completion and cancellation release the caller’s abort listener.

## 7. Accessibility and mobile

- Tabs use `tablist`, `tab`, and `tabpanel` semantics with roving tabindex; the active tab combines an accent underline with a semibold label, and stable space separates the tab row from the content panel.
- Arrow keys, Home, and End move focus to the selected tab in the final render after asynchronous queries; repeated input follows the latest request. At either endpoint, repeating Home or End keeps the current panel and its vertical scroll position in both settings and the sidebar. Moving focus away, window blur, hiding, or closing the view cancels that request without reclaiming focus or using a fixed delay.
- Tabs may scroll horizontally on narrow screens; RTL keeps ordering and icon meaning correct.
- Coarse-pointer targets are at least 44 CSS pixels.
- State never relies on color alone; badges and text communicate together.
- Result menus, checkboxes, and disclosure controls have readable labels.

When full host acceptance is selected, use a real desktop host and, for `isDesktopOnly: false`, the current Android emulator. Select representative host coverage by change impact; Confirmed serious product defects affecting a release block that release. Missing host/tool evidence stays unverified and is assessed by risk; it does not automatically block publication or add a separate approval step. Claim acceptance only for observed passing scope. Documentation-only or host-independent logic changes may omit hosts with a recorded reason; the full matrix is not required every time. Android physical devices and iOS are out of scope; historical physical-device evidence is supplemental only and never a release gate. Automated DOM tests cannot substitute for desktop-host or Android-emulator conclusions.

## Broken body hint interaction

The three imperative settings tabs remain. Broken links contains the Show broken links in note text toggle, Off by default; legacy potential-body settings never enable it. Thin warning-colored waves use theme variables in editor and reading views. Off, source events and unload clear old hints immediately.

Hints supplement native link display without wrapping or replacing reading text, changing href, or intercepting clicks and context menus. Reading hover/focus exposes the reason within the owning window's viewport, flipping above when bottom space is insufficient and allowing oversized content to scroll. Escape closes it while retaining or returning link focus. Touch and keyboard users can run Diagnose broken links in the current note to inspect reasons and navigate to proven source ranges. Changing pages focuses the first result on the new page. Selecting a result focuses the corresponding text in the editor, including when the editor normalizes the note’s line endings.

The diagnostic list shows at most 50 rows per page, hides single-page pagination and wraps long paths. Read-only actions select current source text without creating links. Pending saved text, caches or indexing shows an explicit waiting state; an empty list means no confirmed diagnostics with a proven body range, not that every link is valid. Unreliable reading mappings retain command/sidebar access without text-order guessing. Reading-mode diagnostics use the text displayed by the issuing pane and wait when it differs from the saved source. A change of mode or displayed text invalidates navigation from an older diagnostic list.

## Index diagnostics disclosure

The existing index metrics are a native summary/details panel and remain initially collapsed. The current settings window remembers their expansion across category redraws; closing settings clears that state in memory without new persisted keys. Index ready/scanning/error status, retry/rebuild controls and save errors remain outside the disclosure and are always readable. Expected rule dialogs, periodic presets and ignore-rule editors are functional controls, not tutorials; their behavior and warnings are unchanged.

The plain summary sits below the index status and action. Its chevron follows the reading direction when closed and points down when open. Keyboard focus is visible on the whole summary row.

Name the effect of a setting and explain what changes in the note. Keep searchable terms and literal syntax such as Glob, `YYYY-MM-DD` intact. Use the same labels in controls, guides and examples across supported languages.
