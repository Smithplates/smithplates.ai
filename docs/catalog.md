# Plugin catalog

`npm run build` reads `sources/registry/` offline. The catalog and local search
share the `/plugins/` entry in the site inventory. The browser filters the
rendered releases. With scripts disabled, all releases remain visible.
Browsing never fetches a publisher asset or runs a plugin.

## Refresh a pin

Use a clean site checkout, the site's [Node setup](../README.md#preview-locally),
Git, Python 3.11+ and [uv](https://docs.astral.sh/uv/). Start with a fresh
full clone of the public registry. From the site root:

```sh
SITE="$PWD"
REGISTRY="$(mktemp -d)/registry"
git clone --single-branch --branch main --no-tags https://github.com/Smithplates/rusty-smithy-plugin-registry.git "$REGISTRY"
```

Review the registry's `pyproject.toml`, `uv.lock` and v1 schemas. Install
the registry's locked validators in that clone. Keep the same clone and
environment throughout the review.

```sh
cd "$REGISTRY"
uv sync --locked
PY="$REGISTRY/.venv/bin/python"
"$PY" -I -B "$SITE/test/test_refresh_catalog.py" -v
cd "$SITE"
"$PY" -I -B scripts/refresh_catalog.py "$REGISTRY" --check
"$PY" -I -B scripts/refresh_catalog.py "$REGISTRY"
git status --short --untracked-files=all -- sources/registry
git diff -- sources/registry
```

- `--check` verifies the existing pin byte for byte against its position on
  `origin/main` and prints both commits. A newer tip is allowed.
- Refresh resolves the clone's `origin/main` once. It reads the v1 schemas
  at that commit and walks the full first-parent chain, oldest first.
  `registry_tools.registration.snapshot` copies regular Git blobs for
  `registry/`, `plugin_db/` and `history/`. Each changed tree passes
  `validation.validate_transition` and `validation.load_snapshot`. This
  checks generated indexes, immutable release evidence, dependencies,
  advisories and alias history across intermediate revisions.
- The script checks the existing pin before replacing it. It stages only
  the files below, runs the Node reader, then swaps directories. A failed
  validation leaves the old pin intact. Restore a damaged pin from Git
  before retrying. Use a new clone to pick up later merges.

Review **every** changed or newly listed file. Check new releases against
their approval commits. Compare exact tags, manifest versions, publisher IDs,
targets, prerequisites, documentation evidence and advisories. For a move,
verify the same repository ID and the retired name in registry history.
An advisory can change even when the search index stays identical.
Withdrawals must remain visible and carry a warning.

```sh
"$PY" -I -B scripts/refresh_catalog.py "$REGISTRY" --check
npm test
npm run build
npm run test:browser
```

Inspect `/plugins/` in the [local preview](../README.md#preview-locally).
Submit `sources/registry/` together for review. Keep imported documentation
in separate changes after the catalog pin is accepted.

## Roll back

In a clean site checkout, restore the entire `sources/registry/` directory
from the last reviewed site revision. For example, set `REVISION` to that
site commit and run `git restore --source="$REVISION" --worktree -- sources/registry`.
Repeat the checks and review the diff. If this would drop an approval needed
by existing documentation or hide a known withdrawal, keep the newer data
and correct the site or refresh from a corrected registry revision.

## Writer and renderer interface

| Path under `sources/registry/` | Contents |
| --- | --- |
| `metadata.json` | `registryCommit` (full lowercase SHA of the snapshot) and `approvals` |
| `plugin_db/search-index.json` | Original v1 search rows at that commit, including withdrawals |
| `plugin_db/packages/<owner>/<repo>.json` | Original v1 package records, with current lowercase paths; absent for an empty registry |
| `history/aliases.json` | Original mapping of retired lowercase repository names to numeric IDs, when present |

`approvals[String(releaseId)]` contains exactly `registryCommit` and
`repository` from the **first** mainline commit containing that release.
The name preserves spelling and case at approval, even across transfers.
The current name, status and advisory come from the pinned package.
Check that the site pin contains the expected approval and release evidence
before proposing documentation. Stop for a refresh on missing or stale data.

`readCatalog()` in [`src/registry.mjs`](../src/registry.mjs) returns
`{ registryCommit, approvals, packages, aliases }`. `packages` is an array of v1
package records with releases sorted by descending numeric manifest version.
The offline reader checks identities, search rows, statuses and link schemes.
`aliases` maps retired names to IDs, including moves between approvals.
Use the refresh checker for exact bytes and Git history.

For each opted-in plugin, `pluginMetadata(catalog, pkg, release, plugin)`
returns the expected versioned `metadata.json`, including the original
approval, `docsDir`, source commit, authors, license and file evidence.
It returns `undefined` without a matching opt-in. The renderer must verify
the metadata, files and content independently before setting `verifiedPlugin`
to that metadata on the accepted index page. Use
`pluginRoute(repositoryId, plugin.name, release.manifest.version)` for
`/plugins/<repositoryId>/<plugin>/<version>/` and pass the same catalog to
`build({ pages, catalog })`.

The catalog links locally only when both route and `verifiedPlugin` match.
Otherwise it labels the package's HTTPS `documentation` link as external
or reports unavailable documentation. Tags stay independent of versions.
No install actions or version recommendations appear in the catalog.
