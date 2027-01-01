# smithplates-http-python

Generate FastAPI servers, HTTPX or HTTPX2 clients, and shared Pydantic models
from a projected Smithy 2.0 JSON AST. The Rust executable and library use the
same HTTP planner, checked operations and templates.

## Standalone package prerequisites

A standalone release depends only on the HTTP feature-core model package, not
the aggregate `Smithplates/Smithplates` package or CLI:

- Model package: `Smithplates/smithplates-http-core:v0.1.0`
  (`smithplates-http-models` 0.1.0), containing the three HTTP trait models
  imported before Smithy projection:
  `smithplates.codegen.http.client-bindings.smithy`,
  `smithplates.codegen.http.model-policies.smithy` and
  `smithplates.codegen.http.smithy`.
- Runtime libraries stay separate application prerequisites: Python 3.12,
  Pydantic 2 and the selected HTTP library; FastAPI for servers, `websockets`
  for WebSocket clients and `opentelemetry-api` for telemetry. Building the
  standalone executable requires Rust 1.101.0.
- The package installs only the `smithplates-http-python` executable. It does
  not install or run the aggregate `smithplates` CLI and reads projected
  Smithy 2.0 JSON on stdin.

Keep the provider version, `Smithplates/smithplates-http-core:v0.1.0` and
runtime pins aligned. To upgrade or roll back, replace the provider executable
and matching model package together, then regenerate into a fresh output
directory and compare before switching. Never mix model package versions or
depend on `Smithplates/Smithplates`. Releases use only the guarded `Release`
workflow after maintainer approval; do not tag or publish from a local branch.

## Run the generator

Build with Rust 1.101.0. From the repository root:

```sh
cargo build --locked
target/debug/smithplates-http-python \
  --settings tests/fixtures/http-httpx2-client-api/settings.json \
  --output target/widgets \
  < tests/fixtures/http-httpx2-client-api/model.json
```

The generated package starts at `target/widgets/src/generated`. Add
`target/widgets/src` to `PYTHONPATH` to import it. Install Pydantic 2 and the
selected HTTP library in the application. Use FastAPI for servers,
`websockets` for WebSocket clients and `opentelemetry-api` for telemetry.
The [test locks](tests/) give two tested dependency sets for Python 3.12.

Pass the language settings directly in `--settings`. This example generates
the server and both client modes in one package:

```json
{
  "python": {
    "http": {
      "server": {
        "webFramework": "fastapi",
        "validation": {"strict": true, "extra_fields": "forbid"}
      },
      "client": {"httpLibrary": "httpx", "mode": "both"},
      "outputs": [{"sourceOutputDir": "src/generated", "testOutputDir": "tests"}]
    }
  }
}
```

- Include `server`, `client`, or both. `server: {}` selects FastAPI with strict
  request validation and `extra_fields: "ignore"`. Other policies are `allow`
  and `forbid`. `client: {}` selects async HTTPX. Choose `httpx` or `httpx2`
  with `async`, `sync`, or `both`.
- `python.openTelemetry` accepts `enabled`, `traces` and `metrics`. Each
  side can override individual flags in its own `openTelemetry` block. This
  provider owns the runtime helpers in
  `resources/python/src/http/telemetry/`; the shared `_otel.py` helper stays
  byte-identical to the SQL provider copy. Identical generated paths are
  emitted once and conflicting content is rejected. Custom decks using
  `classpath:python/src/telemetry` resolve the HTTP helpers in this provider.
  Applications configure providers.
- `rootNamespace` defaults to `generated`. Set `modelsPackageName` to
  override shared model imports. A side's `packageName` changes service imports.
- To split packages, set `http.namespacePackages` to `true`. Give each entry
  in `http.outputs` its own `sourceOutputDir` and `targets` list, for example
  `{"sourceOutputDir":"sdk/generated","targets":["client"]}`. Assign
  `server`, `client`, `models` and `runtime` to the desired roots. Include all
  required roots on `PYTHONPATH`. Filter by `services` and primary `tags`;
  model-only entries can select exact `namespaces`.

Settings and external templates resolve from `SMITHY_ROOT_DIR` or the current
directory. Use `--inspect` with a planned path in place of `--output` to
print the template context without writing files. Warnings and failures go
to standard error.

## Request arguments and defaults

Python methods list ordinary path labels in URI order, followed by the greedy
label. For `/items/{folder+}/meta/{name}`, call `read_tree(name, folder)`.
Slashes in `folder` stay intact. The client encodes slashes in `name` as `%2F`.

Pydantic and FastAPI use the member's `@default` before the target shape's
default. `@default(null)` cancels inheritance; a `@required` field then needs
a value. A query or header parameter used as a `@multipartFile` filename must
be a required string without an effective default.

## Embed the library

```rust
use smithplates_http_python::generate;
use std::path::Path;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let model = serde_json::from_slice(&std::fs::read("tests/catalog.json")?)?;
    let settings = serde_json::json!({"python":{"http":{
        "client":{}, "outputs":[{"sourceOutputDir":"src/generated","testOutputDir":"tests"}]
    }}});
    let result = generate(&model, &settings, Path::new("."))?;
    for warning in result.warnings {
        eprintln!("{warning}");
    }
    for (path, bytes) in result.artifacts {
        println!("{}: {} bytes", path.display(), bytes.len());
    }
    Ok(())
}
```

`generate` returns all relative paths and bytes in memory. A failure returns
a diagnostic with `stage` and `message`. Hosts using the HTTP planner directly
can register `smithplates_http_python::BACKEND`. Each plan gets its own
renderer and caches; operation lookups include the service ID.

## Edit templates

Copy `templates/` to an editable directory. Set `python.enableExternalTemplates`
to `true` and `python.templateSourcesDirectory` to the copy. Keep its directory
structure, including `fastapi/operation.py`, which the route template includes.
Run the generator after each edit. It checks typed expressions in every branch
and reloads pages and includes on each generation. Static helpers such as
`py_models/model_validation.py` are copied verbatim. Authenticated or signed
operations require the original bundled HTTP sources.

For an additional output deck, set `additionalTemplatesDirectory` on the
selected side. See [the example settings](tests/fixtures/http-additional-templates-external/settings.json)
and [its deck](tests/external/http-additional-templates-external/outputs.json).

## Verify

```sh
cargo fmt --package smithplates-http-python --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cargo build --locked
uv venv --python 3.12
for lock in tests/pylock.pydantic213.toml tests/pylock.pydantic214.toml; do
  uv pip sync --strict --preview-features pylock "$lock"
  .venv/bin/python -B tests/verify.py
done
```

The Python runner compares 25 projections with the recorded exit status,
diagnostics, relative paths and SHA-256 hashes of unformatted files. It runs
the behavior tests against fresh packages, checks split imports, and exercises
both transports in every mode with telemetry on and off. Strict mypy checks
cover the generated clients and the Pydantic validation helper.
