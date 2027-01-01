# smithplates-http-rust

Generate Rust request constructors, an async reqwest client or a synchronous
ureq client from a projected Smithy 2.0 JSON AST. The binary and library use
the same HTTP planner, Rust naming rules and checked templates.

## Standalone package prerequisites

A standalone release depends only on the HTTP feature-core model package, not
the aggregate `Smithplates/Smithplates` package or CLI:

- Model package: `Smithplates/smithplates-http-core:v0.1.0`
  (`smithplates-http-models` 0.1.0), containing the three HTTP trait models
  imported before Smithy projection:
  `smithplates.codegen.http.client-bindings.smithy`,
  `smithplates.codegen.http.model-policies.smithy` and
  `smithplates.codegen.http.smithy`.
- Runtime libraries stay separate application prerequisites: request bindings
  use only the Rust standard library; synchronous ureq clients use ureq 3.5.1
  with only `rustls` and `serde_json = "=1.0.151"`; asynchronous reqwest
  clients use the reqwest, serde, serde_json and Tokio features listed in
  [tests/reqwest/Cargo.toml](tests/reqwest/Cargo.toml). Building the standalone
  executable requires Rust 1.101.0.
- The package installs only the `smithplates-http-rust` executable. It does
  not install or run the aggregate `smithplates` CLI and reads projected
  Smithy 2.0 JSON on stdin.

Keep the provider version, `Smithplates/smithplates-http-core:v0.1.0` and
runtime pins aligned. To upgrade or roll back, replace the provider executable
and matching model package together, then regenerate into a fresh output
directory and compare before switching. Never mix model package versions or
depend on `Smithplates/Smithplates`. Releases use only the guarded `Release`
workflow after maintainer approval; do not tag or publish from a local branch.

## Generate

With Rust 1.101.0, run from this checkout:

```sh
cargo +1.101.0 build --locked -j 2
target/debug/smithplates-http-rust \
  --settings tests/fixtures/bindings.json --output target/example \
  < tests/fixtures/files.json
```

This writes `target/example/src/files/bindings.rs`. The example deliberately
uses one input with two label orders, so the planner warns about the second
operation. Replace `--output target/example` with
`--inspect src/files/bindings.rs` to print its template context.

The settings file contains the language key directly:

```json
{
  "rust": {
    "http": {
      "rootNamespace": "files",
      "client": { "bindingsOnly": true },
      "outputs": [{ "sourceOutputDir": "src", "testOutputDir": "tests" }]
    }
  }
}
```

Choose one `rust.http.client` object:

| Client | Selection | Generated modules |
| --- | --- | --- |
| Request constructors | `{"bindingsOnly":true}` | `bindings.rs` |
| Async (default) | `{}` or `{"httpLibrary":"reqwest","mode":"async"}` | `mod.rs`, `client.rs`, `runtime.rs`, `models.rs`, `http_problem.rs` |
| Synchronous | `{"httpLibrary":"ureq","mode":"sync"}` | `mod.rs`, `bindings.rs`, `client.rs`, `runtime.rs` |

Omitting `mode` selects `async`; omitting `httpLibrary` selects `reqwest`.
Set both for ureq. `both`, `ureq.sync` as a library name, blocking reqwest
and combinations of `bindingsOnly: true` with either selector fail before
publication. Select one `@httpService` per output. Use `services` or `tags`
on an output entry to narrow the selection. Each operation needs `@http`
and at least one `@tags` value.

For a replacement client, `additionalTemplatesDirectory` can point to
`classpath:rust/src/http/client` to include the shared reqwest `mod.rs`
and `runtime.rs`. The bundled GET clients select their own [deck](resources/rust/src/http/client/get.json).
An external override of `rust.http.client` with `targets: ["client"]`
can choose its own method names, wire bindings and document responses.
Selecting the bundled runtime also checks the transport contract. Model-only
outputs check the names of selected models and the types their fields
reference, including types from other namespaces. Repeated definitions in
a tag group fail generation. Grouping a bundled client by model still
checks all types its operations use. Service and authentication checks
still apply.

For in-process generation, pass the same two JSON values and the directory
used to resolve relative template paths:

```rust
let tree = smithplates_http_rust::generate(&model, &settings, root)?;
for warning in &tree.warnings {
    eprintln!("{warning}");
}
for (relative_path, bytes) in &tree.artifacts {
    // Publish the validated tree or compare it with an earlier generation.
    println!("{}: {} bytes", relative_path.display(), bytes.len());
}
```

`model` and `settings` are `serde_json::Value`; `root` is a `&std::path::Path`.
The library returns `Result<smithplates_http_core::Generation,
smithplates_http_core::Diagnostic>` and writes no files. Hosts composing
providers can register `smithplates_http_rust::BACKEND`.

## Use the requests

The request module uses only the standard library. From an application
with the generated tree under `src/`:

```rust
#[path = "files/bindings.rs"]
pub mod bindings;

fn main() -> Result<(), bindings::BindingError> {
    let input = bindings::FileInput {
        folder: "a/b".into(),
        file_key: "one/two +".into(),
        accept: None,
        request_id: None,
    };
    let request = bindings::describe_file("https://example.test/api", &input)?;
    assert_eq!(request.method, "GET");
    assert_eq!(request.path(), "/api/folders/a%2Fb/files/one/two%20%2B");
    assert_eq!(request.headers[0].1, "application/json");
    assert_eq!(request.status, 200);
    assert_eq!(request.payload, bindings::Payload::Document);
    Ok(())
}
```

`Request` exposes `method: &'static str`, `url: String`,
`headers: Vec<(&'static str, String)>`, `status: u16` and `payload: Payload`.
`path()` includes the base path. The caller sends the request, checks the
expected status and decides how to read a `Document` or `Blob`. `Debug`
omits the URL and header values.

### Shared GET subset

Bindings-only and ureq support these operations. Async reqwest uses the
same constructors for explicit success payloads.

- Unauthenticated GET, no query, request body, WebSocket or response headers.
  Use one 2xx status that permits a body and one required non-streaming
  `@httpPayload` targeting `Document` or `Blob`.
- Required string `@httpLabel` members. Ordinary labels encode `/` as `%2F`.
  A greedy `{label+}` preserves `/` between segments. UTF-8 bytes outside
  `A-Z a-z 0-9 - . _ ~` are percent-encoded. Empty and dot segments fail.
- String `@httpHeader` members and a static request header are supported.
  Optional headers take `Option<String>`: `None` uses the modeled string
  default if present, otherwise omits the header. Required headers take
  `String`. Values must be printable ASCII. Transport-controlled headers
  such as `Host` and `Content-Length` are rejected.
- Use an absolute `http://` or `https://` base with a host, optional port and
  optional unescaped ASCII path. Credentials, queries, fragments and dot
  segments are rejected by the constructors.
- Modeled errors require async reqwest. Unsupported bindings and colliding
  generated names fail generation.

## Use a client

Generate with [sync.json](tests/fixtures/sync.json) or
[async.json](tests/fixtures/async.json) and include `pub mod files;` in
`src/lib.rs`. Both clients expose `files::client::Client::new(base_url)`.
They disable redirects and limit response bodies to 1 MiB by default.
The limit is inclusive and applies while reading bodies of unknown length.
For GET payloads, both transports return `UnexpectedStatus(code)` for an
undeclared status before checking the body. Keep automatic decompression
disabled in the dependency features. Both transports request
`Accept-Encoding: identity` by default and report `Transport` for an
unexpected encoding on success or a modeled error.

- **ureq:** use [ureq 3.5.1 with only `rustls`](tests/sync/Cargo.toml)
  and `serde_json = "=1.0.151"` for document
  responses. `client.describe_file(&input)` takes `files::bindings::FileInput`
  and returns `Result<serde_json::Value, TransportError>`. `download_file`
  returns `Vec<u8>` on success. Set `client.max_response_bytes` to change
  the limit. `UnexpectedStatus(u16)` preserves the received status.
- **reqwest:** use [these dependency features](tests/reqwest/Cargo.toml)
  for reqwest, serde, serde_json and Tokio. `client.describe_file(&input,
  None).await` takes `files::models::FileInput` and an optional timeout.
  It returns the output structure or the operation's typed error. For the
  example, read `description.data` or `contents.bytes`. Set
  `client.runtime.max_response_bytes` to change the limit. Existing JSON
  operations retain scalar headers and labels, repeated queries, nested
  and document bodies, modeled errors and the `AuthProvider` interface.

## Templates and verification

To evaluate editable pages, copy `templates/` and set
`rust.enableExternalTemplates` to `true` and `rust.templateSourcesDirectory`
to the copy's path. The interpreter checks includes and unused branches.
Authenticated or signed services require unmodified bundled HTTP sources.
The Rust decks under `resources/rust/src/http/` select the modules to emit.

```sh
cargo +1.101.0 fmt --all --check
cargo +1.101.0 clippy --workspace --all-targets --locked -j 2 -- -D warnings
cargo +1.101.0 test --workspace --locked -j 2
bash tests/clients.sh
```

The workspace tests compile a dependency-free request consumer with `rustc`.
The Bash script requires `sha256sum`. It regenerates both clients, checks
the [original catalog output](tests/fixtures/catalog.sha256), verifies the
sync dependency tree excludes reqwest and Tokio, then runs the locked
consumer suites against local HTTP servers.
