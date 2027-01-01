# Plugins

## Registered packages

{{catalog}}

## Bundled generators

The Smithplates CLI preview includes five generators. They run in the CLI process and need no separate plugin installation.

- `python.http` for [FastAPI routes](smithplates:docs/usage/python-fastapi-routing.md) and [Python clients](smithplates:docs/usage/python-client-bindings.md)
- `typescript.http` for [Fetch or axios clients](smithplates:docs/usage/typescript.md)
- `rust.http` for [Rust clients](smithplates:docs/usage/rust-http-client.md) or request bindings
- `python.sql` for [async SQLite and PostgreSQL repositories](smithplates:docs/usage/sql-plugin.md)
- `java.sql` for [Jakarta Persistence entities](smithplates:docs/usage/java-jpa.md)

Use the [settings examples](smithplates:docs/usage/configuration.md#common-layouts) to combine targets or [follow a tutorial](/guides/).

## Standalone providers

Each standalone language provider uses a matching HTTP or SQL model package. Check the [provider prerequisites](smithplates:docs/usage/rust-install.md#standalone-provider-packages) before running [one generator](smithplates:docs/usage/rust-run.md#run-one-generator).
