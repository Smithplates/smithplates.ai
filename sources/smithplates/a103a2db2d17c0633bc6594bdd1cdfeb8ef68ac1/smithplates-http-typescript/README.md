# smithplates-http-typescript

Generate TypeScript models, Fetch or axios clients, and native WebSocket
clients from a projected Smithy 2.0 JSON model. The Rust library and the
standalone executable use the same HTTP planner, templates and renderer.

## Standalone package prerequisites

A standalone release depends only on the HTTP feature-core model package, not
the aggregate `Smithplates/Smithplates` package or CLI:

- Model package: `Smithplates/smithplates-http-core:v0.1.0`
  (`smithplates-http-models` 0.1.0), containing the three HTTP trait models
  imported before Smithy projection:
  `smithplates.codegen.http.client-bindings.smithy`,
  `smithplates.codegen.http.model-policies.smithy` and
  `smithplates.codegen.http.smithy`.
- Runtime libraries stay separate application prerequisites: Node.js 22 or
  newer and npm for building and running generated TypeScript; install `axios`
  in the application for axios clients. Fetch and WebSocket clients use the
  platform APIs. Building the standalone executable requires Rust 1.101.0 and
  the executable itself needs no Node.js installation at runtime.
- The package installs only the `smithplates-http-typescript` executable. It
  does not install or run the aggregate `smithplates` CLI and reads projected
  Smithy 2.0 JSON on stdin.

Keep the provider version, `Smithplates/smithplates-http-core:v0.1.0` and
runtime pins aligned. To upgrade or roll back, replace the provider executable
and matching model package together, then regenerate into a fresh output
directory and compare before switching. Never mix model package versions or
depend on `Smithplates/Smithplates`. Releases use only the guarded `Release`
workflow after maintainer approval; do not tag or publish from a local branch.

## Run the example

From the repository root, build with Rust 1.101.0 and generate the
[warehouse client](tests/fixtures/warehouse.json):

```sh
cargo build --locked
target/debug/smithplates-http-typescript \
  --settings tests/fixtures/settings.json \
  --output target/warehouse < tests/fixtures/warehouse.json
```

The executable reads the projected JSON from stdin. It embeds the templates
and needs no Rust or Node.js installation at runtime. Use a dedicated output
directory. The example writes `src/generated/example/warehouseApi/client/clientRegistry.ts`
under `target/warehouse`.

The [settings file](tests/fixtures/settings.json) contains the language
configuration directly:

```json
{
  "typescript": {
    "http": {
      "client": { "httpLibrary": "fetch" },
      "outputs": [
        { "sourceOutputDir": "src/generated", "testOutputDir": "test" }
      ]
    }
  }
}
```

Choose `fetch` or `axios` explicitly. Omit `mode` or set it to `async`.
For axios, install `axios` in the consuming application. Both clients
group operations by their first Smithy tag. The [split settings](tests/fixtures/grouped-settings.json)
put clients and shared runtime files in `src/generated` and models from
`example.data` in `models/generated`.

Both clients reject blob payloads before writing output. Response
`@httpPayload` is supported only on a success body targeting a structure
or union without dynamic headers. Each operation needs a distinct status
for success and each modeled error, including inherited errors.

## Call a client

Map `generated/*` to the source directories in your TypeScript configuration
and runtime or bundler. See [tests/tsconfig.json](tests/tsconfig.json) for
the compiler mapping. TypeScript preserves these imports in emitted JavaScript.

```ts
import { createApiClients } from "generated/example/warehouseApi/client/clientRegistry";

const { warehouseClient } = createApiClients("https://api.example.com");
const result = await warehouseClient.assignShelfSku(
  "request-1", "shelf/2", "tenant", false, ["one", "two"], "sku-123",
);
```

Method arguments follow this order: headers, ordinary path labels in URI
order, the greedy label (if present), queries, then body fields.

- Fetch returns modeled error bodies and rejects unexpected statuses. By
  default axios rejects non-2xx statuses before the generated parser runs.
  To parse modeled errors, pass an axios instance with a suitable `validateStatus`
  as the second argument to `createApiClients`.
- For authenticated REST operations, use Fetch. Pass an `AuthProvider` as
  `createApiClients(baseUrl, fetch, provider)` for bearer tokens or API keys.
  The browser manages cookies. See [authentication tests](tests/clients/auth.test.ts).
- Both transports generate a separate `clients/websocketClient.ts` using
  the global `WebSocket` API. See the [chat example](tests/clients/chat.test.ts).
- Authenticated axios or WebSocket operations, signed requests and blob
  HTTP payloads fail validation before publication.

## Embed the generator

Call `smithplates_http_typescript::generate(&model, &settings, root)` with
two `serde_json::Value` inputs and a `&std::path::Path` for relative template
directories. On success, `Generation.artifacts` maps relative paths to bytes
and `Generation.warnings` contains the diagnostics. The caller writes the
files. A failure returns a `Diagnostic` with the stage and message.

Hosts that compose HTTP providers can register
`smithplates_http_typescript::BACKEND` with `smithplates_http_core`.

## Edit templates

Copy [templates/](templates/) to `pages/`. Set `enableExternalTemplates`
to `true` and `templateSourcesDirectory` to `"pages"` directly under
`typescript`. Paths resolve from `SMITHY_ROOT_DIR` or the working directory.
Regenerate after editing a page or include. The generator checks expressions
even in inactive branches. It copies `ts_client/model_validation.ts` verbatim.
Authenticated operations require unmodified bundled HTTP sources.

To inspect the deck variables for one output path without writing files:

```sh
target/debug/smithplates-http-typescript \
  --settings tests/fixtures/settings.json \
  --inspect src/generated/example/warehouseApi/clients/warehouseClient.ts \
  < tests/fixtures/warehouse.json
```

## Verify

Use Rust 1.101.0, Node.js 22 or newer, and npm:

```sh
cargo fmt --all --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cargo build --locked
npm ci --ignore-scripts
npm test
```

The Rust tests compare embedded and editable pages, check template errors
and verify rejected requests leave no output. The Node.js suite generates
fresh clients, compares paths and SHA-256 hashes with the
[manifest](tests/fixtures/expected.json) recorded from
[Smithplates at `8e367975`](https://github.com/Smithplates/Smithplates/tree/8e3679757ddd7792410add3efcfe80f2afba2742),
compiles them with strict TypeScript checks and runs the clients. The axios
and grouped tests use loopback HTTP servers on ephemeral ports. Use
`npm test -- /path/to/binary` to check a prebuilt executable.
