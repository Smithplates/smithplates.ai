# Versioned plugin guides

The site hosts a plugin's Markdown and images after registry approval and a
separate site review. The [catalog](catalog.md) links each release to its
accepted guide. Until then, it shows the package's external HTTPS
`documentation` link or “Documentation unavailable”. Hosted guides keep
the external link with the publisher credits.

## Prepare and preview a guide

Set `docsDir` on each participating entry in `plugins`. For example,
`"docsDir": "docs/report/"` selects `docs/report/index.md` and its companion
files at the release's source commit. Use the path from the repository root.
One final slash is optional. Omit `docsDir` to skip hosting.

Supply nonblank `authors` and `license` in the manifest. Opting in confirms
permission to redistribute the Markdown and images with attribution. Check
third-party material and include required notices. Keep plugin names unique
ignoring case and limit each opted-in name and manifest version to 100
characters. The release tag can differ from the numeric manifest version.

From a [configured site checkout](../README.md#preview-locally), run:

```sh
node src/preview-plugin.mjs /path/to/publisher-checkout docs/report/
node src/preview-plugin.mjs /path/to/publisher-checkout docs/report/ --serve
```

The first command checks one guide and exits. The second also serves a
temporary build at <http://127.0.0.1:4173/preview/>. Set `PORT` to change
the port. Stop with Ctrl+C and rerun after edits. The preview checks local
references outside the guide against the checkout and shows a placeholder
for those links. It never serves the rest of the publisher repository.
Registration checks the manifest and combined release limits separately.

### Files and links

- Include `index.md` at the guide root. Give each Markdown page one nonempty
  `#` heading. Use UTF-8 without NUL. Limit each page to 512 KiB.
- Use local `.png`, `.jpg`, `.jpeg`, `.gif` or `.webp` images up to 2 MiB
  each. Provide meaningful alt text. The checker inspects image containers;
  verify the rendered images in a browser.
- Use nonempty regular files. No symlinks. Each release can include 128
  files and 8 MiB total, counting each plugin's copy.
- `docsDir` and paths relative to it each allow 240 ASCII characters and
  12 components. Each component must match `[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}`.
  Avoid trailing dots, Windows device names and paths that differ only by
  case, including directory names. File extensions are lowercase.
- Link to `[Setup](guides/setup.md#options)`, `[Overview](../index.md)` or
  `[Examples](examples/)` relative to the Markdown file. Heading IDs follow
  GitHub's slug rules. `examples.md` and `examples/index.md` would both
  claim `examples/`; choose one. Missing local pages, images or fragments
  and conflicting references report the publisher file and line.
- Use relative paths for source files outside `docsDir`. For example, in
  `docs/report/index.md`, `[Source](../../README.md)` opens the file at the
  pinned commit. End directory links with `/`. Paths must stay inside the
  repository. The site also pins GitHub `blob` and `tree` links in the
  publisher repository for `main`, `master`, `HEAD` or the release tag.
  Other HTTPS links remain external. The offline site build cannot verify
  external targets or fragments outside the snapshot.
- Fenced examples and tables render as Markdown. Raw HTML is escaped.
  Publisher text cannot select layouts, run scripts, include files or set
  routes. Remote images and absolute site paths fail validation.

## Review a site snapshot

Refresh the [registry pin](catalog.md#refresh-a-pin) separately. Follow the
[PR review checks](review.md) before accepting a guide. Each proposal adds one directory:

```text
content/plugins/<repositoryId>/<plugin>/<version>/
  metadata.json
  docs/index.md
  docs/guides/setup.md
  docs/media/chart.png
```

`metadata.json` must equal `pluginMetadata()` from the reviewed catalog.
It records schema version 1, the first approving registry commit and
repository name, repository and release IDs, tag, plugin, version, source
commit, exact `docsDir`, authors, license and file evidence. The build
requires a regular metadata file up to 1 MiB and an exact match for the
sorted paths, byte sizes and SHA-256 digests of the original files.

Check the source and release links, redistribution rights, attribution,
images and advisories in the local preview. Correct publisher content in a
new release. Preserve existing snapshots, including after repository moves
and withdrawals.

```sh
npm test
npm run build
npm run test:browser
npm run serve
```

Open `/plugins/` and follow the exact release's link. At 320 pixels wide,
use Tab and Enter to open **Switch version** and **Guide pages**. Selecting
a version keeps the current page when available and falls back to that
version's overview otherwise.

### Routes and history

- Share `/plugins/<repositoryId>/<plugin>/<version>/` or the **Permanent
  link** on a nested page. A transfer keeps that numeric repository ID.
  Source and release links use the current repository name. The registry's
  alias history identifies intermediate names after multiple transfers.
- `/plugins/<repositoryId>/<plugin>/latest/` serves the highest active
  **hosted** version's overview, comparing the three version components
  numerically. Its links use the versioned paths. With no active hosted
  version, the guide says so and the build omits the alias.
- The current pin supplies status and advisories. Deprecated and withdrawn
  guides remain in version history. Withdrawn pages warn against installation.
  Search labels guides by repository, plugin and version and skips withdrawn
  pages and aliases.

### Build with a separate reviewed catalog and guide root

Run from the site checkout. Point `pluginRoot` at the directory containing
the numeric publisher directories. Use a separate output directory: the
build replaces `outputRoot/dist/`.

```js
import { build } from './src/build.mjs';
import { readCatalog } from './src/registry.mjs';

const inventory = build({
  catalog: readCatalog('/path/to/sources/registry'),
  pluginRoot: '/path/to/content/plugins',
  outputRoot: '/path/to/preview',
});
console.log(inventory.get('/plugins/').links);
```

`build()` defaults to the site's `sources/registry/`, `content/plugins/` and
`dist/`. An absent default guide directory or an empty directory yields
the catalog alone. A supplied `pluginRoot` must exist. An unapproved version
or incomplete snapshot stops the build before it replaces the output.
