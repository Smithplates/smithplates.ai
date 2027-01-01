# smithplates.ai

Static preview of the [Smithplates](https://github.com/Smithplates/Smithplates) website. Node renders Markdown with `markdown-it`, assigns heading IDs with `github-slugger` and checks the generated HTML with `parse5`.

## Preview locally

Use Node.js 24.24.0 (`.node-version`) and its bundled npm. From the repository root:

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:4173/>. To change the port, use `PORT=8080 npm run dev`. The server listens on loopback. Stop it with Ctrl+C.

`dev` builds once and serves `dist/`. After edits, run `npm run build` in another terminal and refresh the browser. `npm run serve` serves an existing `dist/` without rebuilding. Use HTTP so root-relative URLs and search work.

## Check a change

```sh
npm test
npm run build
./node_modules/.bin/playwright install chromium --only-shell
npm run test:browser
```

On a minimal Linux system, use `./node_modules/.bin/playwright install --with-deps chromium --only-shell` to install the required system libraries too. This can require administrator access.

With Chromium already installed, skip the download and run `CHROMIUM_PATH=/usr/bin/chromium npm run test:browser` with the path to your executable.

- Node tests compare clean builds, exercise the server and search, and check that broken links, fragments, images and route collisions fail the build.
- Playwright and axe-core check direct visits, keyboard navigation, search, accessibility and narrow layouts.
- The read-only **Check site** workflow compares two builds and uploads `dist/` as `site-<commit>`. Extract its contents into an empty `dist/` and run `npm run serve` to inspect that build. The workflow does not deploy.

After installing dependencies and Chromium, the build and checks run offline. They need no credentials or adjacent checkouts.

## Content and routes

`src/site.mjs` explicitly lists pages and assets. Adding a file alone never publishes it. Use one `#` heading per page. It supplies the title. Internal page links include a trailing slash, for example `[Guides](/guides/)`. Raw HTML is escaped.

| Input | Destination |
| --- | --- |
| Site Markdown in `content/` | `/`, `/get-started/`, `/guides/`, `/reference/`, `/plugins/`, `/404.html` |
| `content/blog/index.md` and approved `content/blog/<slug>.md` | `/blog/` and `/blog/<slug>/` |
| First-party revisions in `sources/` | Pinned project links; guide pages use `/guides/<slug>/` |
| Reviewed `content/plugins/<repositoryId>/<plugin>/<version>/` snapshots (`metadata.json` and `docs/`) | `/plugins/<repositoryId>/<plugin>/<version>/` |
| Listed files in `assets/` | `/assets/` |

The [plugin catalog](docs/catalog.md) reads the reviewed `sources/registry/` snapshot. Refresh it separately from documentation imports. The sample guide, article and plugin versions live only in tests.

`src/build.mjs` builds one inventory of routes, sources, titles, anchors and links. `src/template.mjs` renders the page layout. Search reads `/search-index.json` from the same build, excluding the error page.

## Update a project revision

Site Markdown uses links such as `[HTTP quickstart](smithplates:docs/tutorials/http.md)`. The build expands `smithplates:` using `sources/smithplates.json` without fetching GitHub.

1. Choose a reviewed public Smithplates commit. Replace `commit` with its full 40-character SHA.
2. Check linked files, fragments, commands and expected output at that revision. The offline checker only verifies local destinations.
3. Update affected Markdown with the pin, run the checks above and inspect the rendered links.

To roll back, restore the pin and affected content together from the last reviewed revision and rebuild.
