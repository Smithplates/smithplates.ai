# Reference

Check the [supported targets and limits](smithplates:docs/usage/support.md) for each generated language, framework and database. The [CLI platform requirements](smithplates:docs/usage/rust-install.md#platform-support) apply to the machine running the generator.

## Settings

Use language keys such as `python` or `typescript` at the top of `settings.json`. Keep model imports and commands in `smithy-build.json`.

- [HTTP settings](smithplates:docs/usage/configuration.md#http-settings): select a server or client and set `httpLibrary`. For authenticated TypeScript REST requests, choose `fetch`.
- [SQL settings](smithplates:docs/usage/configuration.md#sql-settings): select `sqlite` or `postgres` and set `migrationLocation`.
- [Output entries](smithplates:docs/usage/configuration.md#output-entry-fields): set `sourceOutputDir`, `testOutputDir` and service filters.
- [Python OpenTelemetry](smithplates:docs/usage/python-opentelemetry.md): configure traces and metrics for HTTP and SQL.

## CLI and templates

[Run the CLI](smithplates:docs/usage/rust-run.md) with Java Smithy or a projected JSON model. To customize output, [inspect the template inputs](smithplates:docs/usage/rust-inspect.md) and check the [template syntax](smithplates:docs/usage/rust-custom-templates.md).
