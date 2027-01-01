# Plugins

## Bundled generators

The Smithplates CLI preview includes five generators. Enable them with language settings in one file:

- `python.http` for FastAPI routes and Python clients
- `typescript.http` for Fetch or axios clients
- `rust.http` for Rust clients or request bindings
- `python.sql` for async SQLite and PostgreSQL repositories
- `java.sql` for Jakarta Persistence entities

Use the [settings examples](smithplates:docs/usage/configuration.md#common-layouts) to combine targets. Bundled generators run in the CLI process and need no separate plugin installation.

## Standalone providers

Each standalone language provider uses a matching HTTP or SQL model package. Check the [provider prerequisites](smithplates:docs/usage/rust-install.md#standalone-provider-packages) before running [one generator](smithplates:docs/usage/rust-run.md#run-one-generator).

The list above describes bundled capabilities. No registered releases are listed here.
