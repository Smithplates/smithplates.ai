# Site layout

`src/template.mjs` renders the pages in `src/site.mjs`. The build uses the same inventory for primary navigation, search and link checks. Keep project links in Markdown as `smithplates:` URLs.

## Content

- **Home:** `layout: 'home'` uses the introduction, then two level-two sections for quickstarts and the example. Each level-three heading in the example starts a step. Put the filename in an inline-code paragraph immediately before its fence. The remaining level-two sections follow the example.
- **Guides, reference and plugins:** use one level-one heading. Top-level `##` headings with IDs supply the “On this page” links. A child page links back to its section. The catalog has room for wider controls and tables.
- **Blog:** `/blog/` and its children use serif body text. A page can supply `article: { author, date, description }` alongside `route` and `source`. Each field is optional. `author` supplies plain byline text, `date` takes `YYYY-MM-DD` in UTC, and `description` supplies the HTML meta description. Omitted fields stay empty. The test article lives only in `test/fixtures/`.

### Check the example after a source update

Run the pinned HTTP quickstart and compare the following excerpts in `content/index.md` with the files on disk. Keep indentation and blank lines. The three ownership labels must stay in this order at every width:

1. **Your Smithy model:** `model/api.smithy` from `@readonly` through `HealthCheckOutput`.
2. **Generated HTTPX client:** the `health_check` method in `src/generated/example/api/widget_api/client/system_client.py` under the build output.
3. **Your application:** the `SystemApi` class in `check_http.py`.

Check the final line, `GET /health: 200 ok`. The homepage shows excerpts; the linked tutorial supplies setup, imports, settings and the complete check.

The home illustration comes from `docs/art/smithplates.png` in the pinned [Smithplates repository](https://github.com/Smithplates/Smithplates). The footer links its source and includes `assets/smithplates.LICENSE`. Keep the full 1600 × 440 frame in `assets/smithplates.webp`; CSS crops the sides to fit. To recompress with ImageMagick, run `magick smithplates.png -strip -define webp:method=6 -quality 86 assets/smithplates.webp`.

## Type and color

The stylesheet uses local fonts: system sans for documentation, Georgia or a serif fallback for headings and articles, and monospace for code. Body text starts at `1rem`, documentation at `1.1rem` and articles at `1.2rem`. Prose stays within `72ch`.

The code columns stack below `73rem` of available space. Below `60rem`, navigation collapses and the contents move above the text. Below `44rem`, code wraps by default. Manual choices for each listing and the contents persist across resizes until the next page load.

| Use | Foreground / background | Contrast |
| --- | --- | ---: |
| Body | `#102d39` / `#fffbf2` | 13.96:1 |
| Links | `#075965` / `#fffbf2` | 7.74:1 |
| Preview label | `#983716` / `#fffbf2` | 7.03:1 |
| Contents links | `#075965` / `#f5eddd` | 6.87:1 |
| Code | `#fffbf2` / `#0a2330` | 15.69:1 |
| Focus on paper | `#0055ad` / `#fffbf2` | 7.00:1 |
| Focus on code | `#ffd185` / `#0a2330` | 11.35:1 |

## Review

Run the [preview checks](../README.md#check-a-change). To save full-page comparisons outside the site, set `LAYOUT_SCREENSHOTS` to an empty directory when running `npm run test:browser`. The layout suite builds its own temporary site with sample guide, article and plugin pages. It checks desktop and 320 CSS pixels, normal and doubled root text, skip links, keyboard interaction and WCAG A/AA axe rules through 2.2.

Repeat these paths with a keyboard and screen reader:

- Home → Get started → project setup. From “Try it locally”, reach both quickstarts and the Petstore. Find the existing-model path next to Get started.
- Home → Reference → target matrix. Open “On this page” → Settings → HTTP settings. Find Troubleshooting in the same contents.
- Search → enter a plugin name and version → Tab to the matching result → Enter. In the test build use `report plugin 1.0.0`. Check version selection on pages with multiple versions.
- “Skip to content” focuses the main content. “Back to top” focuses the masthead. Tab through the brand, navigation or Menu, and Search. Check the main heading, section order, press image description and visible focus. Escape returns focus to Menu, Search or the disclosure summary.
- Resize Reference from desktop to mobile and back. “On this page” should collapse above the article and reopen in the sidebar. Open or close it manually, then resize again. Its state should hold.
- When all lines fit on desktop, Tab should reach Copy and skip the code block. At 320 CSS pixels, long lines should wrap. Turn Wrap off, Tab to the code and scroll with the arrow keys. Resize twice and check your choice. Repeat inside a disclosure that started closed.
- When a listing fits after resizing, Wrap disappears. If it had focus, check that focus moves to Copy or, without clipboard access, the code. Copy a wrapped listing and check the announcement and pasted indentation.
- Disable JavaScript. Check primary links, heading links, narrow-screen wrapping and keyboard scrolling of long unwrapped lines. Repeat at 320 CSS pixels and 200% text. Only wide tables and unwrapped code should scroll sideways.
