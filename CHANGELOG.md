# Changelog

## 0.3.1

The first published schema-v1 close-out release. It contains the 0.3.0
pre-release work (never tagged or published) plus the fixes below.

- **Session-scoped workspace resolution.** A subagent session is not a workspace
  member: the prompt section and the agent tools now resolve the registered
  workspace containing the session's cwd instead of falling back to the first
  registered workspace. A subagent can no longer read or write another project's
  vocabulary.
- **CLI changed-set correctness.** `--changed` reads Git's NUL-delimited,
  unquoted paths, so non-ASCII and special-character paths are not corrupted and
  findings in those files are no longer silently filtered out.
- **CLI gate fails closed.** A missing vocabulary or a truncated scan now exits 2
  instead of reporting a clean result. The CLI docs and Actions example require a
  committed vocabulary.
- **`semantic_get`** no longer prints a stray slash in its symbol-miss message.
- No vocabulary format change: still `version: 1`; five tools and nine routes.
- Upgrade notes: [docs/upgrading-to-0.3.1.md](docs/upgrading-to-0.3.1.md). CLI
  reference: [docs/cli.md](docs/cli.md). Schema contract:
  [docs/schema-evolution.md](docs/schema-evolution.md).

## 0.3.0

> **Pre-release only.** This version was pushed as a branch and was never tagged
> or published on npm; 0.3.1 is the first public release.

The last schema v1 release: the format is frozen, the default prompt is cheaper,
and registration plus CI get faster.

- **Vocabulary schema v1 is frozen.** `version: 1` stays, and `lifecycle` is the
  last optional field. v2 (`behaviors`) is still a draft; 0.3.0 implements no v2
  code.
- **New optional `lifecycle: planned | active | deprecated`.** Omitted means
  `active`; `planned` and `deprecated` are skipped by `term-unmapped` and marked in
  the prompt. An older 0.2.x plugin ignores the field and drops it on its next save,
  so do not downgrade and save without a backup.
- **`announceDetail` now defaults to `compact`.** The injected section keeps
  `id -> symbol` and drops notes; explicit `full` still includes them. On the
  63-concept sample the block drops from 6,883 to 3,110 characters.
- **Batch registration.** `semantic_upsert` accepts `concepts` and reports each item
  separately; one bad item does not block the rest. `id-format` issues carry a
  suggested id but are never auto-corrected. Writes are atomic.
- **Read-only CLI and CI gate.** `dsh-semantic-drift scan --changed --json` scans the
  workspace and reports findings touching changed files; exit codes are 0/1/2. It
  never writes the vocabulary. An Actions example is in
  [docs/github-action.yml](docs/github-action.yml).
- **0.2.2 is included.** The local `/health` and `/state` `announceDetail` fix was
  never published on its own; it ships here.
- No vocabulary version bump and no tool-count change: five tools and nine routes.
- Upgrade notes: [docs/upgrading-to-0.3.1.md](docs/upgrading-to-0.3.1.md). CLI
  reference: [docs/cli.md](docs/cli.md). Schema contract:
  [docs/schema-evolution.md](docs/schema-evolution.md).

## 0.2.2

This local hotfix was never published on its own; it ships in 0.3.1.

A local hotfix; this version is not published to npm.

- `/semantic-drift/health` and `GET /semantic-drift/state` now report the
  effective `announceDetail` (`full` or `compact`). The active prompt detail is
  visible without reading the injected section; the default and the prompt
  output are unchanged.
- No vocabulary format change and no tool-schema change.

## 0.2.1

A small patch for scan hygiene and prompt cost.

- **Default excludes now skip package caches and common build artifacts.**
  New vocabularies start with `.nuget/**`, `artifacts/**`, `.tmp/**`,
  `TestResults/**` and `BenchmarkDotNet.Artifacts/**` in `exclude`. Existing
  vocabulary files keep their own list and are not rewritten.
- **New `announceDetail: full | compact` setting.** `compact` drops the note
  text from the injected vocabulary section; the default stays `full`, so the
  prompt is unchanged unless the setting is switched.
- Dependencies: `@deepseek-ai/schemastery` 3.19.0 and `jsdom` 31.0.0.
- No vocabulary format change: `version: 1` files stay valid, and the five tool
  schemas are unchanged.

## 0.2.0

Vocabulary editing and hierarchy, without a format change.

- **A concept id can be renamed from the panel.** The concept form no longer
  locks the id field; saving a changed id replaces the entry the form was
  opened on instead of appending a second one, and the accepted exceptions stay
  with the concept. A duplicate new id is still refused with the usual
  positioned issue, and the hint explains that the change is a rename.
- **The concept tree follows every id segment.** Ids are no longer grouped only
  by their first segment: `a.b.c` nests under `a` and `a.b`, each branch shows a
  concept count and an aggregated drift count, and its **+** pre-fills the next
  id segment. A node may be both a concept and a branch (`a.b` plus `a.b.c`);
  its row selects the concept while the caret opens the children. Concept rows
  use two lines — the current id segment, then the canonical symbol with a left
  inset — while the counts stay at the right edge as compact chips. Selection is
  one tinted surface across the whole row rather than a box around the label;
  branch **+** buttons stay faintly visible before hover; and one theme-aware
  row hover covers the caret and the label in both light and dark themes.
  Search opens the matching path, and the add buttons stay limited to real
  branches.
- **Switching workspace closes the open editor.** A concept form or the raw YAML
  editor belongs to the workspace it was opened on; when the panel moves to
  another workspace, the editor closes and its unsaved fields are dropped
  instead of being applied to the new workspace.
- The id format guidance now says "at least two lowercase, dot-separated
  segments (e.g. `a.b`)" in the store, the panel and both READMEs. The
  vocabulary version stays `1`: this release changes presentation only.
- **Behavior drift plan.** The #12 roadmap — agent-driven summaries,
  deterministic function fingerprints, human review, schema v2 migration and
  the validation-repo requirements — is written down in
  [docs/behavior-drift-roadmap.md](docs/behavior-drift-roadmap.md).

## 0.1.6

An interaction pass across the panel and the agent-prompt switch.

- **Required concept fields** — `id`, `terms`, `kind` and `canonical.symbol` carry
  the dark-red asterisk and `aria-required`; the optional type, unit and note keep
  their "(optional)" labels. A refused save keeps its positioned issues in the
  form and does not repeat them in a banner or badge.
- **Feedback channels are now final** — success confirmations (**Save**, copy,
  accept, restore) use the filled footer badge treatment shared with the state
  markers; click to dismiss, or let the **Notifications close after** setting close
  it. Operation failures that need detail use dismissible banners with their
  issues and, where useful, retry. There is no toast.
- **Prompt injection moved to the header** — the switch sits beside the workspace
  mode and is stored per workspace in the hidden `announceByWorkspace` map on the
  plugin row. Workspaces without an entry keep the `announceToAgent` default. The
  settings dialog is down to three groups.
- **macOS window chrome** — the header pads by `--dsh-frame-top-clearance` and
  marks itself `data-window-drag`, so its title clears the traffic lights and the
  collapsed-sidebar controls while the blank header strip stays draggable.

## 0.1.6-pre.3

Same internal 0.1.6 pass; this corrects the feedback channel chosen in pre.2.

- The toast is gone. **Save** and the other operation confirmations now use the
  footer badge channel, with the same filled badge treatment as the stale-scan
  and changed-vocabulary state markers. The badge closes on click, or after the
  **Notifications close after** seconds (0 keeps it).
- Failures that need detail are dismissible **banners** with their positioned
  issues and a retry control where one applies. Validation issues remain inline
  in the form that caused them.
- The prompt switch now carries the same immediate styled hover tip as the
  toolbar buttons, and the tip says that turning it on adds roughly 500-3,500
  tokens per request.

## 0.1.6-pre.2

Still the 0.1.6 interaction pass, still internal and unpublished. This cut
standardizes feedback, moves the prompt switch to the workspace header, and makes
the panel clear the macOS window chrome.

- **Feedback channels** are now four, with one lifetime each: validation issues
  stay in the form, persistent banners describe page state (never scanned, invalid
  vocabulary), toasts report one action's result at the bottom, and footer badges
  stay state flags. The READMEs document the table.
- A saved result is a filled toast at the bottom of the panel, white on a deep
  success colour. Clicking it dismisses it; otherwise it closes after the
  **Notifications close after** seconds (0 keeps it). Errors without positioned
  issues use the same toast; errors that the form can explain stay in the form.
- The prompt-injection switch moved from the settings dialog to the panel header,
  beside the workspace-follow control. Its value is now **per workspace**: the
  header switch writes a hidden `announceByWorkspace` map on the plugin row
  (`POST /semantic-drift/settings` carries the workspace), and the prompt section
  reads that map live. Workspaces without an entry keep the `announceToAgent`
  default. The settings dialog is down to three groups.
- On macOS the header pads by `--dsh-frame-top-clearance` and marks itself
  `data-window-drag`, the same convention the Plugins and Automation tasks pages
  use, so the title no longer lands under the traffic lights or the collapsed
  sidebar controls; the blank header strip remains a window drag region.

## 0.1.6-pre.1

Internal build: 0.1.6 is an interaction pass, and this first cut fixes the
concept form's error feedback and required-field signalling. It is not tagged or
published; the pre-release suffix keeps it off npm's `latest` line until the pass
is done.

- A refused concept save no longer repeats itself in the bottom notice. The form
  already renders every positioned issue under its fields, so a missing id, term
  or canonical symbol stays in the form where it can be corrected. A failure with
  no positioned issue (for example an unreachable host) still uses the bottom
  notice, because the form has nothing to point at.
- The concept form marks its four required fields — `id`, `terms`, `kind` and
  `canonical.symbol` — with a dark-red asterisk, and the same controls expose
  `aria-required`. The optional type, unit and note keep their "(optional)"
  labels. No native `required` attribute is used: the host owns validation, and
  the browser's own bubble would replace the in-form issues.

## 0.1.5

- The panel's settings dialog was rebuilt around what actually belongs to the browser:
  workspace following, scanning and cache, display and notices, in four groups, plus
  the agent-prompt switch. Every change takes effect immediately and the **Save** /
  **Done** buttons are gone — the dialog closes with the × in its title bar.
- Project-level settings (vocabulary path, citation style, tool minimum confidence,
  the three scan budgets, and the detector set) moved out of the panel to the bundle's
  **Configuration** block under **Plugins → Installed Plugins →
  `dsh-semantic-drift`**. The plugin registers that block into the
  `plugins.bundle.config` seat and supplies the field table, the labels and the
  controls; the form and the writes are DSH's own live config form, which addresses the
  plugin by its profile entry id (`semantic-drift`) and needs no save channel from us.
- Every configuration field is schemastery **volatile** now, so DSH shows it as
  editable and commits an edit in place without unmounting the plugin row: a change is
  in force from the next read, and there is nothing to save, reload or toggle.
- `announceToAgent` stays in the panel, in its agent-prompt group, and the
  Configuration block leaves it out when it renders. The switch keeps working the same
  way — committed in place, the prompt section stays registered and returns an empty
  text while it is off, so one click turns the injection on or off and the next prompt
  assembly already reflects it. The previous behaviour reported a save and left the
  switch where it was.
- New read-only `GET /semantic-drift/config` route: the mounted surface is nine routes
  now instead of eight. It answers the field table alone — names, kinds, descriptions,
  defaults, bounds, options — and no values.
- `POST /semantic-drift/settings` carries one field now, `announceToAgent`, the only
  thing the panel writes; the retired `patch` member is refused with 400, so no caller
  writes a field behind DSH's form.
- The version is shown only in the panel footer (`vX.Y.Z`); the settings dialog no
  longer repeats it.

## 0.1.4

- Published through **OIDC trusted publishing**: the release workflow holds no npm
  token and no secret to rotate, and the tarball carries a provenance statement
  signed by GitHub Actions. No runtime change.
- A trusted publisher entry that allows direct publishing (and dist-tags) is now
  required for a release; the previous token fallback stays documented for rollback.

## 0.1.3

- The GitHub release title is the tag (`v0.1.3`), not `vv0.1.3`: the workflow
  prefixed a name that already starts with `v`.
- Release notes stay generated from the commits since the previous tag.

## 0.1.2

A small release that exercises the automated pipeline (tag -> tests -> npm publish
-> GitHub release). One user-visible change:

- The settings dialog shows the plugin version next to the effective configuration,
  so an update can be confirmed without scrolling to the footer.

## 0.1.1

First public release.

- One versioned vocabulary per workspace (`.dsh/semantics.yaml`), validated before
  every write and written atomically.
- Four detectors, ten rules: duplicated types (copy / parameterized derivative /
  divergent values), contract drift that ignores inheritance and nested helpers,
  spelling variants including a canonical spelling the code never uses, and unmapped
  terms.
- Accepted exceptions as records: reason + minimal scope, editable, rewordable,
  removable, undoable, each reporting how many findings it mutes right now.
- Five agent tools and one prompt section, with a panel switch to turn the injection
  off and stop its recurring token cost.
- Panel: concept tree and detail, drift list, raw YAML editor, unclassified findings,
  scan memory with a dated report, remembered page, workspace following or pinning.
- Read-only scan, no daemon, no index; parsed files reused between runs; workspace
  scoped; a write must name its workspace.

## 0.1.0

Development builds. Same feature set before the first public release; no public tag.
