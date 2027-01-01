# Review a plugin documentation import

Protect `main` with required pull requests, maintainer approval of the latest
head and the **preview** job in **Check site**. Require branches to be up to
date before merging and dismiss stale approvals. Require owner review for
changes to the workflow and checker. A PR can propose edits to its own
workflow; verify which workflow ran and reject skipped checks. Keep merges
manual.

## What CI checks

On a pull request, `preview` checks out the current target branch with full
history. It fetches the PR as Git objects and requires its tip to equal the
event's head SHA. The target branch supplies Node's version and the
[checker](../scripts/check-plugin-changes.mjs). No proposed code runs during
this check.

The checker compares the entire PR head tree with its merge base. Ordinary
site work, including `content/plugins.md`, can proceed separately. A change
under `content/plugins/` must add exactly one directory:

```text
content/plugins/<repositoryId>/<plugin>/<manifest-version>/
  metadata.json
  docs/index.md
  docs/<other approved paths>
```

- Only regular `100644` blobs are allowed. No edits, deletions, extra files,
  tooling, workflow or catalog changes can accompany the import.
- The current target must still lack that destination, even if another PR
  landed identical bytes. Unrelated merges can advance the target.
- The reviewed catalog supplies the file list. A missing or withdrawn release
  blocks the import. A repository move or a changed release ID, status or
  advisory requires a branch update and fresh review.

The existing tests, clean builds and browser checks then run on the exact
head. The build validates metadata and file contents against the pin.
To repeat the tree check offline, use a trusted checkout of current `main`
with both commits and full history available. Set `PR_HEAD` to the reviewed
40-character head SHA:

```sh
node scripts/check-plugin-changes.mjs "$(git rev-parse HEAD)" "$PR_HEAD"
```

## Before merging

1. Check the registry approval, original repository name, repository and
   release IDs, tag, manifest version, source commit and `docsDir`. Compare
   all paths, sizes and SHA-256 digests with the approved release. Verify
   authorship, attribution and permission to redistribute every page and image.
2. Inspect the diff and the `site-<head SHA>` [preview](../README.md#check-a-change).
   Check links, warnings and attribution. Treat publisher files as data;
   never run publisher code.
3. Immediately before merging, compare the site pin with fresh registry
   `main`. The [catalog check](catalog.md#refresh-a-pin) permits an older pin:
   compare the two printed SHAs and review the current package **status and
   advisory**, including changes absent from the search index. Refresh a
   stale pin in a separate PR first. Stop for a missing or withdrawn release;
   retain earlier snapshots and show the current warning. Review deprecation
   notices before accepting deprecated documentation.
4. Confirm the reviewed head and site base still match the successful run.
   If either moved, update the branch as needed, run all required checks
   again and renew review. An earlier passing status cannot establish current
   eligibility. Merge only after these checks; CI does not deploy.

To update an eligible open import, merge current `main` into the branch.
Keep the exact approved files. Obtain a fresh review and finish the PR
manually. The registry writer only recovers single-parent branches.
Retire the branch after the PR merges. See the
[registry recovery steps](https://github.com/Smithplates/rusty-smithy-plugin-registry/blob/main/docs/site-guides.md#update-an-open-review).
