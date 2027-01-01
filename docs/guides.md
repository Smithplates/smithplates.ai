# Refresh the project guides

[The manifest](../sources/smithplates.json) records the aggregate commit, the
eight repositories pinned by its `rust/Cargo.lock`, and the inventory for
each repository. `files` lists the routes, public source URLs and SHA-256
digests of local copies. `upstream` groups exclusions by reason. `links`
records the other Git paths and fragments checked during import.

The build reads `sources/smithplates/<aggregate commit>/<repository>/`
offline. `.gitattributes` preserves the original snapshot bytes and enforces
LF line endings for the manifest. Make editorial changes in the source
project and refresh after the changes reach public `main`.

## Select the inputs

Use the site's pinned Node version and run `npm ci` once. Refresh also
requires Git with `--no-lazy-fetch` support and complete local clones:

- `Smithplates/Smithplates` at a path of your choice.
- Each provider and library in `providers` in the manifest, cloned under a
  common parent using its GitHub repository name. For example,
  `../smithplates-http-rust/` and `../smithplates-http-core/`.

Use the public GitHub repository as `origin` for each clone. Update their
`origin/main` refs before selecting a new pin. Check the public commit and
its documentation checks, then copy the full 40-character commit ID.
The importer reads Git objects directly, ignores working tree edits and
requires each commit to be reachable from the corresponding local
`origin/main`. It never fetches or runs code from those repositories.

## Refresh and review

From the site root, these commands reproduce the current pin. For an update,
replace the `pin=` assignment with the reviewed commit ID. Adjust the two
directories for your clones. The provider parent defaults to the project
clone's parent.

```sh
project=../Smithplates
providers=..
pin=$(node -p "require('./sources/smithplates.json').commit")
node src/refresh-guides.mjs "$project" "$pin" "$providers"
git diff -- sources/smithplates.json
git status --short -- sources/smithplates
npm test
npm run build
npm run test:browser
```

The importer checks the license, lock, source files, diagram and linked
targets, builds a temporary preview, then repeats the build using only the
candidate inventory. It installs the revision directory before switching
the manifest with a single rename. Failed validation leaves the active
sources and `dist/` untouched. Avoid simultaneous builds and refreshes.
After an interruption, check for a running refresh before removing the
temporary `sources/.refresh-guides/` directory.

Review the manifest and snapshots together. Inspect new prose, links,
commands and images for publication rights and private references. Check
external web links manually. Preview with `npm run serve`:

1. Follow `/get-started/` to `/guides/getting-started/`. Use separate fresh
   directories for `/guides/http/` and `/guides/sqlite/`. Run the commands
   as rendered and compare the results with the guides. The CLI artifact
   can come from an earlier build. Use the build ID, commit and checksum in
   `/guides/rust-install/` for that download.
2. Check `/guides/examples/`, the footer, home credits and Get Started
   download against the same project commit. Each provider guide links to
   its own checkout above the commands. Check that link and the **Source**
   link against the provider revision in `rust/Cargo.lock`.
3. Review the rendered pages. Commit the manifest, snapshots, site links
   and selection rules together.

## Roll back

Start with a clean site checkout. Set `previous_site` to the last reviewed
**site** commit with the desired guides. Use the same `project` and
`providers` directories as for a refresh.

1. **Before running the importer**, restore site links and selection rules
   that depend on files, routes or headings missing at the earlier pin.
   Review the changes in `content/` and `src/`, including `selected()` in
   `src/guides.mjs` and `excluded()` in `src/refresh-guides.mjs`. Select
   only the relevant hunks. Leave the active manifest and snapshots intact.

   ```sh
   git restore -p --source="$previous_site" -- content src
   git diff -- content src
   ```

2. Read the earlier **project** commit from that site's manifest and refresh.
   A stale selection fails during collection; a stale link fails during the
   candidate build. Restore any missed changes before retrying.

   ```sh
   pin=$(git show "$previous_site:sources/smithplates.json" |
     node -p "JSON.parse(require('node:fs').readFileSync(0, 'utf8')).commit")
   node src/refresh-guides.mjs "$project" "$pin" "$providers"
   git diff "$previous_site" -- sources/smithplates.json
   git status --short -- sources/smithplates
   ```

Without the project clones, revert the complete site update, including
links, rules, manifest and snapshots together. In either case, rerun
`npm test`, `npm run build` and `npm run test:browser` and review the diff.

## Scope

- `smithplates:` site links and relative guide links use the same inventory.
  A directory with a selected README opens that guide. Other project files,
  directories and contributor pages open at the pinned GitHub revision.
- The site renders the project and task indexes, current tutorials, usage
  guides, architecture overview, six example READMEs and five language
  provider READMEs. The pipeline appears as a text diagram with its original
  Mermaid source. The remaining contributor, library, historical, generated
  and test documents stay upstream.
- Review new paths in `selected()` and `excluded()` before import. Only
  first-party guides can use standalone anchor tags and plain-text
  `<details>` summaries. Raw HTML stays escaped elsewhere.
- Blog posts remain in `content/blog/`. Registered plugin documentation
  comes through the separate release review process.
